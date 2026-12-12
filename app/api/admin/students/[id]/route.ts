import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, isAdminRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { students } from '@/lib/db/schema'
import { linkStudentByEmail, validatePhotoDataUrl } from '@/lib/student-linking'

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!isAdminRole(access.role)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  const { id } = await context.params
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid student ID.' }, { status: 400 })
  }

  let body: Record<string, unknown>
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
    }
    body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  const [existing] = await db
    .select()
    .from(students)
    .where(and(eq(students.id, id), eq(students.institutionId, access.institutionId)))
    .limit(1)

  if (!existing) {
    return NextResponse.json({ error: 'Student record not found.' }, { status: 404 })
  }

  const updates: Partial<typeof students.$inferInsert> = {}

  if (typeof body.status === 'string') {
    if (!['ACTIVE', 'INACTIVE'].includes(body.status)) {
      return NextResponse.json({ error: 'Invalid student status.' }, { status: 400 })
    }
    updates.status = body.status
  }

  if (body.semester !== undefined) {
    const sem = Number(body.semester)
    if (!Number.isInteger(sem) || sem < 1 || sem > 12) {
      return NextResponse.json({ error: 'Semester must be between 1 and 12.' }, { status: 400 })
    }
    updates.semester = sem
  }

  if (typeof body.course === 'string' && body.course.trim().length >= 2) {
    updates.course = body.course.trim().slice(0, 80)
  }

  if ('photoData' in body) {
    const photoCheck = validatePhotoDataUrl(body.photoData)
    if (!photoCheck.ok) {
      return NextResponse.json({ error: photoCheck.error }, { status: 400 })
    }
    updates.photoData = photoCheck.data
  }

  if (Object.keys(updates).length > 0) {
    await db
      .update(students)
      .set(updates)
      .where(and(eq(students.id, id), eq(students.institutionId, access.institutionId)))
  }

  // Optional explicit email link or sync
  let linked = Boolean(existing.userId)
  if (body.syncLink === true || typeof body.linkAccountEmail === 'string') {
    const targetEmail =
      typeof body.linkAccountEmail === 'string' && body.linkAccountEmail.trim()
        ? body.linkAccountEmail.trim().toLowerCase()
        : existing.email.toLowerCase()

    const userRes = await pool.query(
      `SELECT u.id, cu.role, cu.active
       FROM "user" u
       LEFT JOIN campus_users cu ON cu.user_id = u.id AND cu.institution_id = $2
       WHERE lower(u.email) = $1
       LIMIT 1`,
      [targetEmail, access.institutionId],
    )
    if (!userRes.rowCount) {
      return NextResponse.json(
        { error: `No user account found with email ${targetEmail}. Ask the student to sign up first.` },
        { status: 404 },
      )
    }
    const targetUser = userRes.rows[0]
    if (targetUser.role && targetUser.role !== 'STUDENT') {
      return NextResponse.json(
        { error: `Account ${targetEmail} has role ${targetUser.role} and cannot be linked to a student record.` },
        { status: 409 },
      )
    }
    if (!targetUser.role) {
      await pool.query(
        `INSERT INTO campus_users (user_id, institution_id, role, active) VALUES ($1, $2, 'STUDENT', true) ON CONFLICT (user_id) DO NOTHING`,
        [targetUser.id, access.institutionId],
      )
    }
    if (typeof body.linkAccountEmail === 'string') {
      const alreadyOwned = await pool.query(
        `SELECT id FROM students WHERE user_id = $1 AND id <> $2 LIMIT 1`,
        [targetUser.id, id],
      )
      if (alreadyOwned.rowCount) {
        return NextResponse.json(
          { error: 'That user account is already linked to another student.' },
          { status: 409 },
        )
      }
      await pool.query(
        `UPDATE students SET user_id = $1, linked_at = now() WHERE id = $2 AND institution_id = $3`,
        [targetUser.id, id, access.institutionId],
      )
      linked = true
    } else {
      const res = await linkStudentByEmail(pool, targetUser.id, targetEmail, access.institutionId)
      linked = res.linked
    }
  }

  return NextResponse.json({ ok: true, linked })
}
