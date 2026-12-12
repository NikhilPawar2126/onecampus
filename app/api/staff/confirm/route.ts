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
    return NextResponse.json({ error: 'Invalid confirmation.' }, { status: 400 })
  }

  const { requestId, identityVerified, eventType } = input as Record<string, unknown>
  if (
    typeof requestId !== 'string' ||
    !/^[0-9a-f-]{36}$/i.test(requestId) ||
    identityVerified !== true ||
    !['ENTRY', 'EXIT'].includes(String(eventType))
  ) {
    return NextResponse.json(
      { error: 'Confirm the student identity and choose an entry direction.' },
      { status: 400 },
    )
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const pending = await client.query(
      `SELECT vr.id, vr.qr_token_id, vr.student_id, vr.service_id, vr.expires_at,
              s.status AS student_status, s.institution_id,
              sv.name AS service_name, sv.allowed_roles, sv.track_presence
       FROM verification_requests vr
       JOIN students s ON s.id = vr.student_id
       JOIN services sv ON sv.id = vr.service_id AND sv.institution_id = s.institution_id AND sv.active = true
       WHERE vr.id = $1
         AND vr.staff_user_id = $2
         AND vr.confirmed_at IS NULL
         AND vr.expires_at > now()
         AND s.institution_id = $3
         AND s.status = 'ACTIVE'
       FOR UPDATE OF vr`,
      [requestId, access.userId, access.institutionId],
    )

    if (!pending.rowCount) {
      await client.query('ROLLBACK')
      return NextResponse.json(
        { error: 'This scan has expired or was already confirmed. Scan a fresh QR.' },
        { status: 409 },
      )
    }

    const record = pending.rows[0]
    const allowedRoles = Array.isArray(record.allowed_roles) ? record.allowed_roles : []
    if (!canVerifyService(access.role, record.service_name, allowedRoles)) {
      await client.query('ROLLBACK')
      return NextResponse.json(
        { error: 'Your staff role is no longer authorized for this service.' },
        { status: 403 },
      )
    }

    // Lock the student row to serialize concurrent gate entry/exit checks
    await client.query(`SELECT id FROM students WHERE id = $1 FOR UPDATE`, [record.student_id])

    const permitted = await client.query(
      `SELECT 1
       FROM student_permissions p
       JOIN services sv ON sv.id = p.service_id
       WHERE p.student_id = $1
         AND p.service_id = $2
         AND sv.active = true
         AND p.status = 'ACTIVE'
         AND p.valid_from <= now()
         AND (p.valid_until IS NULL OR p.valid_until > now())`,
      [record.student_id, record.service_id],
    )
    if (!permitted.rowCount) {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'Access is no longer eligible for this service.' }, { status: 403 })
    }

    // Duplicate entry / invalid exit prevention on presence-tracked gate services
    if (record.track_presence) {
      const lastGate = await client.query(
        `SELECT event_type
         FROM access_logs
         WHERE institution_id = $1 AND student_id = $2 AND service_id = $3 AND result_code = 'ACCESS_CONFIRMED'
         ORDER BY created_at DESC
         LIMIT 1`,
        [access.institutionId, record.student_id, record.service_id],
      )
      const isInside = lastGate.rows[0]?.event_type === 'ENTRY'

      if (eventType === 'ENTRY' && isInside) {
        await client.query('ROLLBACK')
        return NextResponse.json(
          { error: 'Duplicate entry prevented: student is already inside campus. Record an exit first.' },
          { status: 409 },
        )
      }
      if (eventType === 'EXIT' && !isInside) {
        await client.query('ROLLBACK')
        return NextResponse.json(
          { error: 'Cannot record exit: student is not currently inside campus.' },
          { status: 409 },
        )
      }
    }

    const token = await client.query(
      `UPDATE qr_tokens SET consumed_at = now()
       WHERE id = $1 AND consumed_at IS NULL AND expires_at > now()
       RETURNING id`,
      [record.qr_token_id],
    )
    if (!token.rowCount) {
      await client.query('ROLLBACK')
      return NextResponse.json(
        { error: 'This QR has expired or was already used. Scan a fresh QR.' },
        { status: 409 },
      )
    }

    await client.query(
      'UPDATE verification_requests SET confirmed_at = now(), event_type = $2 WHERE id = $1',
      [requestId, eventType],
    )
    await client.query(
      'INSERT INTO access_logs (institution_id, student_id, service_id, staff_user_id, event_type, result_code) VALUES ($1,$2,$3,$4,$5,$6)',
      [access.institutionId, record.student_id, record.service_id, access.userId, eventType, 'ACCESS_CONFIRMED'],
    )

    await client.query('COMMIT')
    return NextResponse.json(
      { confirmed: true, eventType, confirmedAt: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store, private' } },
    )
  } catch {
    await client.query('ROLLBACK')
    return NextResponse.json({ error: 'Access could not be recorded. Try scanning again.' }, { status: 500 })
  } finally {
    client.release()
  }
}
