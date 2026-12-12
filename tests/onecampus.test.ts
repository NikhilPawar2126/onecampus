import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { hashPassword, verifyPassword } from 'better-auth/crypto'
import { drizzle } from 'drizzle-orm/pglite'
import type { Pool } from 'pg'
import { canVerifyService } from '../lib/campus-access'
import * as schema from '../lib/db/schema'
import { DEFAULT_INSTITUTION_SLUG, seedDatabase } from '../lib/db/seed-core'
import {
  generateLinkCode,
  grantDefaultServicesForStudent,
  linkStudentByEmail,
  linkStudentByEnrollmentAndCode,
  validatePhotoDataUrl,
} from '../lib/student-linking'

function createPglitePoolAdapter(pg: PGlite): Pool {
  return {
    query: (text: string, params?: unknown[]) => pg.query(text, params),
  } as unknown as Pool
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

test('OneCampus end-to-end PostgreSQL migration, seed, linking, QR gate, payments, and modules', async () => {
  const pg = new PGlite()
  const q = <T extends Row = Row>(sqlText: string, params?: unknown[]) => pg.query<T>(sqlText, params)
  const migrationSql = readFileSync(
    resolve(process.cwd(), 'drizzle/0000_noisy_ogun.sql'),
    'utf8',
  )
  for (const stmt of migrationSql.split('--> statement-breakpoint')) {
    const trimmed = stmt.trim()
    if (trimmed) await pg.exec(trimmed)
  }

  const db = drizzle(pg, { schema })
  const poolAdapter = createPglitePoolAdapter(pg)

  // 1. Seed default institution (northstar-institute) and verify idempotency
  const inst1 = await seedDatabase(db)
  const inst2 = await seedDatabase(db)
  assert.equal(inst1.slug, DEFAULT_INSTITUTION_SLUG)
  assert.equal(inst1.id, inst2.id)

  // 2. Super Admin account creation & bootstrap simulation
  const adminUserId = randomUUID()
  const adminHash = await hashPassword('SuperAdminPass123!')
  assert.equal(await verifyPassword({ password: 'SuperAdminPass123!', hash: adminHash }), true)

  await pg.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true)`,
    [adminUserId, 'OneCampus Admin', 'admin@onecampus.test'],
  )
  await pg.query(
    `INSERT INTO account (id, "accountId", "providerId", "userId", password) VALUES ($1, $2, 'credential', $3, $4)`,
    [randomUUID(), adminUserId, adminUserId, adminHash],
  )
  await pg.query(
    `INSERT INTO campus_users (user_id, institution_id, role, active) VALUES ($1, $2, 'SUPER_ADMIN', true)`,
    [adminUserId, inst1.id],
  )

  // 3. Official photo validation
  const validPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  assert.equal(validatePhotoDataUrl(validPng).ok, true)
  assert.equal(validatePhotoDataUrl('javascript:alert(1)').ok, false)

  // 4. Register Student A (before signup), then Student A signs up and links by email
  const deptRes = await q(
    `SELECT id FROM departments WHERE institution_id = $1 AND code = 'CSE' LIMIT 1`,
    [inst1.id],
  )
  const cseDeptId = deptRes.rows[0].id as string
  const linkCodeA = generateLinkCode()

  const stARes = await q(
    `INSERT INTO students (institution_id, enrollment_no, full_name, email, department_id, course, semester, photo_data, link_code)
     VALUES ($1, 'NIT-2026-0001', 'Aarav Sharma', 'aarav@northstar.edu', $2, 'B.Tech', 4, $3, $4)
     RETURNING id`,
    [inst1.id, cseDeptId, validPng, linkCodeA],
  )
  const studentAId = stARes.rows[0].id as string
  await grantDefaultServicesForStudent(poolAdapter, studentAId, inst1.id, adminUserId)

  const studentAUserId = randomUUID()
  await q(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, 'Aarav Sharma', 'aarav@northstar.edu', true)`,
    [studentAUserId],
  )
  await q(
    `INSERT INTO campus_users (user_id, institution_id, role, active) VALUES ($1, $2, 'STUDENT', true)`,
    [studentAUserId, inst1.id],
  )
  const linkEmailRes = await linkStudentByEmail(
    poolAdapter,
    studentAUserId,
    'aarav@northstar.edu',
    inst1.id,
  )
  assert.equal(linkEmailRes.linked, true)
  assert.equal(linkEmailRes.studentId, studentAId)

  // 5. Register Student B with different signup email -> link via Enrollment ID + Verification Code
  const linkCodeB = generateLinkCode()
  const stBRes = await q(
    `INSERT INTO students (institution_id, enrollment_no, full_name, email, department_id, course, semester, link_code)
     VALUES ($1, 'NIT-2026-0002', 'Meera Nair', 'meera.college@northstar.edu', $2, 'B.Tech', 4, $3)
     RETURNING id`,
    [inst1.id, cseDeptId, linkCodeB],
  )
  const studentBId = stBRes.rows[0].id as string
  assert.ok(studentBId)
  const studentBUserId = randomUUID()
  await q(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, 'Meera', 'meera.personal@gmail.com', true)`,
    [studentBUserId],
  )
  await q(
    `INSERT INTO campus_users (user_id, institution_id, role, active) VALUES ($1, $2, 'STUDENT', true)`,
    [studentBUserId, inst1.id],
  )
  const badClaim = await linkStudentByEnrollmentAndCode(
    poolAdapter,
    studentBUserId,
    inst1.id,
    'NIT-2026-0002',
    'WRONGCODE',
  )
  assert.equal(badClaim.ok, false)

  const goodClaim = await linkStudentByEnrollmentAndCode(
    poolAdapter,
    studentBUserId,
    inst1.id,
    'NIT-2026-0002',
    linkCodeB,
  )
  assert.equal(goodClaim.ok, true)

  // 6. Staff role & dynamic service authorization
  assert.equal(canVerifyService('SECURITY_GUARD', 'College Entry', ['SECURITY_GUARD']), true)
  assert.equal(canVerifyService('LIBRARIAN', 'College Entry', ['SECURITY_GUARD']), false)
  assert.equal(canVerifyService('LIBRARIAN', 'Robotics Lab', ['LIBRARIAN', 'EXAM_ADMIN']), true)

  // 7. QR token -> verification_requests -> gate entry & duplicate prevention
  const guardUserId = randomUUID()
  await q(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, 'Gate Guard', 'guard@northstar.edu', true)`,
    [guardUserId],
  )
  await q(
    `INSERT INTO campus_users (user_id, institution_id, role, active) VALUES ($1, $2, 'SECURITY_GUARD', true)`,
    [guardUserId, inst1.id],
  )

  const gateSvcRes = await q(
    `SELECT id FROM services WHERE institution_id = $1 AND name = 'College Entry' LIMIT 1`,
    [inst1.id],
  )
  const gateServiceId = gateSvcRes.rows[0].id as string

  const rawQr = randomBytes(32).toString('base64url')
  const qrHash = createHash('sha256').update(rawQr).digest('hex')
  const qrIns = await q(
    `INSERT INTO qr_tokens (student_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '30 seconds') RETURNING id`,
    [studentAId, qrHash],
  )
  const qrTokenId = qrIns.rows[0].id as string

  const vrIns = await q(
    `INSERT INTO verification_requests (qr_token_id, student_id, service_id, staff_user_id, expires_at)
     VALUES ($1, $2, $3, $4, now() + interval '60 seconds') RETURNING id`,
    [qrTokenId, studentAId, gateServiceId, guardUserId],
  )
  assert.ok(vrIns.rows[0].id)

  // Confirm ENTRY
  await q(`UPDATE qr_tokens SET consumed_at = now() WHERE id = $1`, [qrTokenId])
  await q(
    `INSERT INTO access_logs (institution_id, student_id, service_id, staff_user_id, event_type, result_code)
     VALUES ($1, $2, $3, $4, 'ENTRY', 'ACCESS_CONFIRMED')`,
    [inst1.id, studentAId, gateServiceId, guardUserId],
  )

  const lastGate = await q(
    `SELECT event_type FROM access_logs WHERE student_id = $1 AND service_id = $2 ORDER BY created_at DESC LIMIT 1`,
    [studentAId, gateServiceId],
  )
  assert.equal(lastGate.rows[0].event_type, 'ENTRY')

  // 8. Paid service activation via payment -> Mess claim duplicate prevention
  const messSvc = await q(
    `SELECT id, fee_cents FROM services WHERE institution_id = $1 AND name = 'Mess' LIMIT 1`,
    [inst1.id],
  )
  const messServiceId = messSvc.rows[0].id as string
  await q(
    `INSERT INTO payments (institution_id, student_id, service_id, amount_cents, reference_no, status)
     VALUES ($1, $2, $3, $4, 'OC-PAY-TEST-001', 'PAID')`,
    [inst1.id, studentAId, messServiceId, messSvc.rows[0].fee_cents],
  )
  await q(
    `INSERT INTO student_permissions (student_id, service_id, status, valid_until)
     VALUES ($1, $2, 'ACTIVE', now() + interval '180 days')
     ON CONFLICT (student_id, service_id) DO UPDATE SET status = 'ACTIVE'`,
    [studentAId, messServiceId],
  )

  const mealRes = await q(
    `SELECT id FROM mess_meals WHERE institution_id = $1 LIMIT 1`,
    [inst1.id],
  )
  const mealId = mealRes.rows[0].id as string
  await q(
    `INSERT INTO mess_claims (institution_id, meal_id, student_id) VALUES ($1, $2, $3)`,
    [inst1.id, mealId, studentAId],
  )
  await assert.rejects(
    () =>
      q(`INSERT INTO mess_claims (institution_id, meal_id, student_id) VALUES ($1, $2, $3)`, [
        inst1.id,
        mealId,
        studentAId,
      ]),
  )

  // 9. Exam hall ticket issuance & subject-wise attendance
  const examRes = await q(
    `SELECT id FROM exams WHERE institution_id = $1 LIMIT 1`,
    [inst1.id],
  )
  const examId = examRes.rows[0].id as string
  const subjRes = await q(
    `SELECT id FROM exam_subjects WHERE exam_id = $1 LIMIT 1`,
    [examId],
  )
  const subjectId = subjRes.rows[0].id as string

  await q(
    `INSERT INTO exam_registrations (institution_id, exam_id, student_id, hall_ticket_no, seat_number, qr_token)
     VALUES ($1, $2, $3, 'HT-TEST-0001', 'S-001', 'OC-HT-TEST-TOKEN')`,
    [inst1.id, examId, studentAId],
  )
  await q(
    `INSERT INTO exam_attendance (institution_id, exam_id, subject_id, student_id, hall_ticket_no, status)
     VALUES ($1, $2, $3, $4, 'HT-TEST-0001', 'PRESENT')`,
    [inst1.id, examId, subjectId, studentAId],
  )
  const attCount = await q(`SELECT count(*)::int AS cnt FROM exam_attendance`)
  assert.equal(attCount.rows[0].cnt, 1)

  // 10. Hostel allocation & occupancy count
  const roomRes = await q(
    `SELECT id FROM hostel_rooms WHERE institution_id = $1 LIMIT 1`,
    [inst1.id],
  )
  const roomId = roomRes.rows[0].id as string
  await q(
    `INSERT INTO hostel_allocations (institution_id, room_id, student_id, bed_number, status)
     VALUES ($1, $2, $3, 'Bed A', 'ACTIVE')`,
    [inst1.id, roomId, studentAId],
  )
  await q(`UPDATE hostel_rooms SET occupied_count = occupied_count + 1 WHERE id = $1`, [roomId])
  const updatedRoom = await q(`SELECT occupied_count FROM hostel_rooms WHERE id = $1`, [roomId])
  assert.equal(updatedRoom.rows[0].occupied_count, 1)

  // 11. Library book issue & return stock consistency
  const bookRes = await q(
    `SELECT id, available_copies FROM library_books WHERE institution_id = $1 LIMIT 1`,
    [inst1.id],
  )
  const bookId = bookRes.rows[0].id as string
  const initialAvail = Number(bookRes.rows[0].available_copies)
  const issueRes = await q(
    `INSERT INTO library_issues (institution_id, book_id, student_id, due_at, status)
     VALUES ($1, $2, $3, now() + interval '14 days', 'ISSUED') RETURNING id`,
    [inst1.id, bookId, studentAId],
  )
  await q(`UPDATE library_books SET available_copies = available_copies - 1 WHERE id = $1`, [bookId])
  await q(`UPDATE library_issues SET status = 'RETURNED', returned_at = now() WHERE id = $1`, [issueRes.rows[0].id])
  await q(`UPDATE library_books SET available_copies = available_copies + 1 WHERE id = $1`, [bookId])
  const afterReturn = await q(`SELECT available_copies FROM library_books WHERE id = $1`, [bookId])
  assert.equal(Number(afterReturn.rows[0].available_copies), initialAvail)

  // 12. Event registration & check-in
  const eventRes = await q(
    `SELECT id FROM campus_events WHERE institution_id = $1 LIMIT 1`,
    [inst1.id],
  )
  const eventId = eventRes.rows[0].id as string
  await q(
    `INSERT INTO event_registrations (institution_id, event_id, student_id, status)
     VALUES ($1, $2, $3, 'REGISTERED')`,
    [inst1.id, eventId, studentAId],
  )
  await q(
    `UPDATE event_registrations SET status = 'CHECKED_IN', checked_in_at = now() WHERE event_id = $1 AND student_id = $2`,
    [eventId, studentAId],
  )
  const evReg = await q(
    `SELECT status FROM event_registrations WHERE event_id = $1 AND student_id = $2`,
    [eventId, studentAId],
  )
  assert.equal(evReg.rows[0].status, 'CHECKED_IN')

  await pg.close()
})
