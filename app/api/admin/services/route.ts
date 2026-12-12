import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { CAMPUS_ROLES, getCampusAccess, isAdminRole, type CampusRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { services } from '@/lib/db/schema'

export async function GET() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  const rows = await db
    .select()
    .from(services)
    .where(eq(services.institutionId, access.institutionId))
    .orderBy(services.name)

  return NextResponse.json({ services: rows })
}

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!isAdminRole(access.role)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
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

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  const category = typeof body.category === 'string' ? body.category.trim() : 'Campus'
  const requiresPayment = Boolean(body.requiresPayment)
  const feeRupees = Number(body.feeRupees ?? 0)
  const feeCents = requiresPayment ? Math.max(0, Math.round(feeRupees * 100)) : 0
  const trackPresence = Boolean(body.trackPresence)
  const grantToActiveStudents = Boolean(body.grantToActiveStudents)
  const rawRoles = Array.isArray(body.allowedRoles) ? body.allowedRoles : ['SECURITY_GUARD']
  const allowedRoles = rawRoles.filter(
    (r): r is string => typeof r === 'string' && CAMPUS_ROLES.includes(r as CampusRole) && r !== 'STUDENT',
  )

  if (name.length < 2 || name.length > 80 || category.length < 2 || category.length > 40) {
    return NextResponse.json({ error: 'Enter a valid service name and category.' }, { status: 400 })
  }
  if (requiresPayment && (!Number.isFinite(feeRupees) || feeRupees <= 0)) {
    return NextResponse.json({ error: 'Paid services require a positive fee amount.' }, { status: 400 })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const inserted = await client.query(
      `INSERT INTO services (
         institution_id, name, description, category, active,
         requires_payment, fee_cents, allowed_roles, track_presence
       )
       VALUES ($1,$2,$3,$4,true,$5,$6,$7::jsonb,$8)
       RETURNING id, name, description, category, active, requires_payment AS "requiresPayment", fee_cents AS "feeCents", allowed_roles AS "allowedRoles", track_presence AS "trackPresence"`,
      [
        access.institutionId,
        name,
        description,
        category,
        requiresPayment,
        feeCents,
        JSON.stringify(allowedRoles.length ? allowedRoles : ['SECURITY_GUARD']),
        trackPresence,
      ],
    )

    const createdService = inserted.rows[0]

    if (!requiresPayment && grantToActiveStudents) {
      await client.query(
        `INSERT INTO student_permissions (student_id, service_id, status, valid_from, valid_until, granted_by_user_id)
         SELECT id, $1, 'ACTIVE', now(), now() + interval '1 year', $3
         FROM students
         WHERE institution_id = $2 AND status = 'ACTIVE'
         ON CONFLICT (student_id, service_id) DO NOTHING`,
        [createdService.id, access.institutionId, access.userId],
      )
    }

    await client.query('COMMIT')
    return NextResponse.json({ service: createdService }, { status: 201 })
  } catch (error) {
    await client.query('ROLLBACK')
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
      return NextResponse.json({ error: 'A service with this name already exists.' }, { status: 409 })
    }
    return NextResponse.json({ error: 'Service could not be created.' }, { status: 500 })
  } finally {
    client.release()
  }
}
