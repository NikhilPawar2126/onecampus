import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, isAdminRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { services, studentPermissions, students } from '@/lib/db/schema'

export async function GET(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!isAdminRole(access.role)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  const { searchParams } = new URL(request.url)
  const studentId = searchParams.get('studentId') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(studentId)) {
    return NextResponse.json({ error: 'Valid studentId is required.' }, { status: 400 })
  }

  const [student] = await db
    .select({ id: students.id })
    .from(students)
    .where(and(eq(students.id, studentId), eq(students.institutionId, access.institutionId)))
    .limit(1)
  if (!student) {
    return NextResponse.json({ error: 'Student not found.' }, { status: 404 })
  }

  const [allServices, perms] = await Promise.all([
    db
      .select()
      .from(services)
      .where(eq(services.institutionId, access.institutionId))
      .orderBy(services.name),
    db.select().from(studentPermissions).where(eq(studentPermissions.studentId, studentId)),
  ])

  const permByService = new Map(perms.map((p) => [p.serviceId, p]))
  const now = Date.now()

  const permissions = allServices.map((svc) => {
    const p = permByService.get(svc.id)
    let effectiveStatus: 'ACTIVE' | 'INACTIVE' | 'EXPIRED' = 'INACTIVE'
    if (p) {
      if (p.status === 'ACTIVE') {
        effectiveStatus = p.validUntil && p.validUntil.getTime() <= now ? 'EXPIRED' : 'ACTIVE'
      } else if (p.status === 'EXPIRED') {
        effectiveStatus = 'EXPIRED'
      } else {
        effectiveStatus = 'INACTIVE'
      }
    }
    return {
      serviceId: svc.id,
      serviceName: svc.name,
      category: svc.category,
      requiresPayment: svc.requiresPayment,
      feeCents: svc.feeCents,
      serviceActive: svc.active,
      status: effectiveStatus,
      validFrom: p?.validFrom?.toISOString() ?? null,
      validUntil: p?.validUntil?.toISOString() ?? null,
    }
  })

  return NextResponse.json({ permissions })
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

  const studentId = typeof body.studentId === 'string' ? body.studentId : ''
  const serviceId = typeof body.serviceId === 'string' ? body.serviceId : ''
  const status = typeof body.status === 'string' ? body.status : ''
  const durationDays = Number(body.durationDays ?? 180)

  if (
    !/^[0-9a-f-]{36}$/i.test(studentId) ||
    !/^[0-9a-f-]{36}$/i.test(serviceId) ||
    !['ACTIVE', 'INACTIVE', 'EXPIRED'].includes(status)
  ) {
    return NextResponse.json({ error: 'Invalid permission details.' }, { status: 400 })
  }

  const [student] = await db
    .select({ id: students.id })
    .from(students)
    .where(and(eq(students.id, studentId), eq(students.institutionId, access.institutionId)))
    .limit(1)
  const [service] = await db
    .select({ id: services.id })
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.institutionId, access.institutionId)))
    .limit(1)

  if (!student || !service) {
    return NextResponse.json({ error: 'Student or service not found.' }, { status: 404 })
  }

  let validUntil: Date | null = null
  if (status === 'ACTIVE') {
    const days = Number.isFinite(durationDays) && durationDays > 0 ? Math.min(durationDays, 1825) : 180
    validUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  } else if (status === 'EXPIRED') {
    validUntil = new Date(Date.now() - 60 * 1000)
  }

  await pool.query(
    `INSERT INTO student_permissions (student_id, service_id, status, valid_from, valid_until, granted_by_user_id, updated_at)
     VALUES ($1, $2, $3, now(), $4, $5, now())
     ON CONFLICT (student_id, service_id)
     DO UPDATE SET status = $3, valid_from = CASE WHEN $3 = 'ACTIVE' THEN now() ELSE student_permissions.valid_from END, valid_until = $4, granted_by_user_id = $5, updated_at = now()`,
    [studentId, serviceId, status, validUntil, access.userId],
  )

  return NextResponse.json({
    ok: true,
    status,
    validUntil: validUntil ? validUntil.toISOString() : null,
  })
}
