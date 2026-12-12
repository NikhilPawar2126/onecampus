import { randomBytes } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, isAdminRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { payments, services, students } from '@/lib/db/schema'

export async function GET() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!isAdminRole(access.role) && access.role !== 'ACCOUNTANT') {
    return NextResponse.json({ error: 'Finance or administrator access required.' }, { status: 403 })
  }

  const rows = await db
    .select({
      id: payments.id,
      studentName: students.fullName,
      enrollmentNo: students.enrollmentNo,
      serviceName: services.name,
      amountCents: payments.amountCents,
      currency: payments.currency,
      paymentMethod: payments.paymentMethod,
      referenceNo: payments.referenceNo,
      status: payments.status,
      paidAt: payments.paidAt,
    })
    .from(payments)
    .innerJoin(students, eq(payments.studentId, students.id))
    .innerJoin(services, eq(payments.serviceId, services.id))
    .where(eq(payments.institutionId, access.institutionId))
    .orderBy(desc(payments.paidAt))
    .limit(100)

  return NextResponse.json({ payments: rows })
}

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!isAdminRole(access.role) && access.role !== 'ACCOUNTANT') {
    return NextResponse.json({ error: 'Finance or administrator access required.' }, { status: 403 })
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

  const enrollmentNo = typeof body.enrollmentNo === 'string' ? body.enrollmentNo.trim().toUpperCase() : ''
  const serviceId = typeof body.serviceId === 'string' ? body.serviceId : ''
  const paymentMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod : 'CAMPUS_DESK'

  if (!enrollmentNo || !/^[0-9a-f-]{36}$/i.test(serviceId)) {
    return NextResponse.json({ error: 'Provide enrollment number and service.' }, { status: 400 })
  }

  const [student] = await db
    .select()
    .from(students)
    .where(and(eq(students.institutionId, access.institutionId), eq(students.enrollmentNo, enrollmentNo)))
    .limit(1)
  const [service] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.institutionId, access.institutionId)))
    .limit(1)

  if (!student || !service) {
    return NextResponse.json({ error: 'Student or service not found.' }, { status: 404 })
  }

  const referenceNo = `OC-FIN-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const res = await client.query(
      `INSERT INTO payments (
         institution_id, student_id, service_id, amount_cents, currency,
         payment_method, reference_no, status, recorded_by_user_id, paid_at
       )
       VALUES ($1,$2,$3,$4,'INR',$5,$6,'PAID',$7,now())
       RETURNING id, reference_no AS "referenceNo"`,
      [
        access.institutionId,
        student.id,
        service.id,
        service.feeCents,
        paymentMethod,
        referenceNo,
        access.userId,
      ],
    )

    await client.query(
      `INSERT INTO student_permissions (student_id, service_id, status, valid_from, valid_until, granted_by_user_id, updated_at)
       VALUES ($1, $2, 'ACTIVE', now(), now() + interval '180 days', $3, now())
       ON CONFLICT (student_id, service_id)
       DO UPDATE SET status = 'ACTIVE', valid_from = now(), valid_until = now() + interval '180 days', granted_by_user_id = $3, updated_at = now()`,
      [student.id, service.id, access.userId],
    )

    await client.query('COMMIT')
    return NextResponse.json({ payment: res.rows[0] }, { status: 201 })
  } catch {
    await client.query('ROLLBACK')
    return NextResponse.json({ error: 'Could not record payment.' }, { status: 500 })
  } finally {
    client.release()
  }
}
