import { randomBytes } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'

const PHOTO_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/
const MAX_PHOTO_LENGTH = 2_200_000 // ~1.6MB binary image

export function generateLinkCode(): string {
  return randomBytes(4).toString('hex').toUpperCase()
}

export function validatePhotoDataUrl(value: unknown): { ok: true; data: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, data: null }
  }
  if (typeof value !== 'string') {
    return { ok: false, error: 'Invalid photograph format.' }
  }
  const trimmed = value.trim()
  if (trimmed.length > MAX_PHOTO_LENGTH) {
    return { ok: false, error: 'Student photograph must be under 1.5 MB.' }
  }
  if (!PHOTO_DATA_URL_RE.test(trimmed)) {
    return { ok: false, error: 'Upload a valid JPEG, PNG, or WebP photograph.' }
  }
  return { ok: true, data: trimmed }
}

export async function grantDefaultServicesForStudent(
  client: Pool | PoolClient,
  studentId: string,
  institutionId: string,
  grantedByUserId?: string | null,
) {
  await client.query(
    `INSERT INTO student_permissions (student_id, service_id, status, valid_from, valid_until, granted_by_user_id)
     SELECT $1, id, 'ACTIVE', now(), now() + interval '1 year', $3
     FROM services
     WHERE institution_id = $2 AND active = true AND requires_payment = false
     ON CONFLICT (student_id, service_id) DO NOTHING`,
    [studentId, institutionId, grantedByUserId ?? null],
  )
}

/**
 * Safely links an unlinked student record to a user account when:
 * 1) the user has an active STUDENT campus_users row in the same institution
 * 2) the user's email matches the student's registered college email (case-insensitive)
 * 3) neither the student record nor the user is already linked elsewhere
 */
export async function linkStudentByEmail(
  client: Pool | PoolClient,
  userId: string,
  email: string,
  institutionId: string,
): Promise<{ linked: boolean; studentId?: string }> {
  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail) return { linked: false }

  const roleCheck = await client.query(
    `SELECT role, active FROM campus_users WHERE user_id = $1 AND institution_id = $2 LIMIT 1`,
    [userId, institutionId],
  )
  if (!roleCheck.rowCount || !roleCheck.rows[0].active || roleCheck.rows[0].role !== 'STUDENT') {
    return { linked: false }
  }

  const alreadyLinked = await client.query(`SELECT id FROM students WHERE user_id = $1 LIMIT 1`, [userId])
  if (alreadyLinked.rowCount) {
    return { linked: true, studentId: alreadyLinked.rows[0].id }
  }

  const updated = await client.query(
    `UPDATE students
     SET user_id = $1, linked_at = COALESCE(linked_at, now())
     WHERE institution_id = $2
       AND lower(email) = $3
       AND user_id IS NULL
     RETURNING id`,
    [userId, institutionId, normalizedEmail],
  )
  if (!updated.rowCount) return { linked: false }
  return { linked: true, studentId: updated.rows[0].id }
}

/**
 * Allows a logged-in STUDENT user to claim their pre-registered student record
 * using their exact enrollment ID and admin-issued verification link code.
 */
export async function linkStudentByEnrollmentAndCode(
  client: Pool | PoolClient,
  userId: string,
  institutionId: string,
  enrollmentNo: string,
  linkCode: string,
): Promise<{ ok: true; studentId: string } | { ok: false; error: string }> {
  const roleCheck = await client.query(
    `SELECT role, active FROM campus_users WHERE user_id = $1 AND institution_id = $2 LIMIT 1`,
    [userId, institutionId],
  )
  if (!roleCheck.rowCount || !roleCheck.rows[0].active || roleCheck.rows[0].role !== 'STUDENT') {
    return { ok: false, error: 'Only student accounts can link to a student identity.' }
  }

  const existing = await client.query(`SELECT id FROM students WHERE user_id = $1 LIMIT 1`, [userId])
  if (existing.rowCount) {
    return { ok: false, error: 'This account is already linked to a student identity.' }
  }

  const normalizedEnrollment = enrollmentNo.trim().toUpperCase()
  const normalizedCode = linkCode.trim().toUpperCase()
  if (!normalizedEnrollment || !normalizedCode) {
    return { ok: false, error: 'Enter both your enrollment ID and verification code.' }
  }

  const matched = await client.query(
    `UPDATE students
     SET user_id = $1, linked_at = now()
     WHERE institution_id = $2
       AND upper(enrollment_no) = $3
       AND upper(coalesce(link_code, '')) = $4
       AND user_id IS NULL
     RETURNING id`,
    [userId, institutionId, normalizedEnrollment, normalizedCode],
  )

  if (!matched.rowCount) {
    return { ok: false, error: 'Enrollment ID or verification code did not match an unlinked student record.' }
  }
  return { ok: true, studentId: matched.rows[0].id }
}
