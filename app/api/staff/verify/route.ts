import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { canVerifyService, getCampusAccess } from '@/lib/campus-access'
import { pool } from '@/lib/db'

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Campus access required.' }, { status: 401 })
  if (access.role === 'STUDENT') return NextResponse.json({ error: 'Staff access required.' }, { status: 403 })

  let input: unknown
  try {
    input = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }
  if (!input || typeof input !== 'object') {
    return NextResponse.json({ error: 'Invalid QR details.' }, { status: 400 })
  }

  const { token, serviceId } = input as Record<string, unknown>
  if (
    typeof token !== 'string' ||
    token.length < 24 ||
    token.length > 128 ||
    typeof serviceId !== 'string' ||
    !/^[0-9a-f-]{36}$/i.test(serviceId)
  ) {
    return NextResponse.json({ error: 'Scan a valid OneCampus QR code.' }, { status: 400 })
  }

  const tokenHash = createHash('sha256').update(token).digest('hex')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const checked = await client.query(
      `SELECT q.id AS token_id, s.id AS student_id, s.full_name, s.enrollment_no, s.email,
              s.status AS student_status, (s.photo_data IS NOT NULL) AS has_photo,
              d.name AS department, s.course, s.semester,
              sv.id AS service_id, sv.name AS service_name, sv.allowed_roles, sv.track_presence
       FROM qr_tokens q
       JOIN students s ON s.id = q.student_id
       LEFT JOIN departments d ON d.id = s.department_id
       JOIN services sv ON sv.id = $2 AND sv.institution_id = s.institution_id AND sv.active = true
       JOIN student_permissions p ON p.student_id = s.id AND p.service_id = sv.id
       WHERE q.token_hash = $1
         AND q.consumed_at IS NULL
         AND q.expires_at > now()
         AND s.institution_id = $3
         AND s.status = 'ACTIVE'
         AND p.status = 'ACTIVE'
         AND p.valid_from <= now()
         AND (p.valid_until IS NULL OR p.valid_until > now())
       FOR UPDATE OF q`,
      [tokenHash, serviceId, access.institutionId],
    )

    if (!checked.rowCount) {
      await client.query('ROLLBACK')
      return NextResponse.json(
        { error: 'This QR is invalid, expired, already used, or not eligible for this service.' },
        { status: 403 },
      )
    }

    const student = checked.rows[0]
    const allowedRoles = Array.isArray(student.allowed_roles) ? student.allowed_roles : []
    if (!canVerifyService(access.role, student.service_name, allowedRoles)) {
      await client.query('ROLLBACK')
      return NextResponse.json(
        { error: 'Your staff role is not authorized for this service.' },
        { status: 403 },
      )
    }

    let currentPresence: 'INSIDE' | 'OUTSIDE' | null = null
    if (student.track_presence) {
      const lastGate = await client.query(
        `SELECT event_type
         FROM access_logs
         WHERE institution_id = $1 AND student_id = $2 AND service_id = $3 AND result_code = 'ACCESS_CONFIRMED'
         ORDER BY created_at DESC
         LIMIT 1`,
        [access.institutionId, student.student_id, student.service_id],
      )
      currentPresence = lastGate.rows[0]?.event_type === 'ENTRY' ? 'INSIDE' : 'OUTSIDE'
    }

    const pending = await client.query(
      `INSERT INTO verification_requests (qr_token_id, student_id, service_id, staff_user_id, expires_at)
       VALUES ($1, $2, $3, $4, now() + interval '60 seconds')
       RETURNING id, expires_at`,
      [student.token_id, student.student_id, student.service_id, access.userId],
    )

    await client.query('COMMIT')
    return NextResponse.json(
      {
        requestId: pending.rows[0].id,
        expiresAt: pending.rows[0].expires_at,
        student: {
          id: student.student_id,
          fullName: student.full_name,
          enrollmentNo: student.enrollment_no,
          email: student.email,
          department: student.department,
          course: student.course,
          semester: student.semester,
          photoUrl: student.has_photo ? `/api/students/${student.student_id}/photo` : null,
        },
        service: student.service_name,
        trackPresence: Boolean(student.track_presence),
        currentPresence,
        suggestedEventType: currentPresence === 'INSIDE' ? 'EXIT' : 'ENTRY',
      },
      { headers: { 'Cache-Control': 'no-store, private' } },
    )
  } catch {
    await client.query('ROLLBACK')
    return NextResponse.json({ error: 'Verification could not be completed.' }, { status: 500 })
  } finally {
    client.release()
  }
}
