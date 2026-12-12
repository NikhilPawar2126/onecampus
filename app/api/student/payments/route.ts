import { randomBytes } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, getLinkedStudent } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { payments, services } from '@/lib/db/schema'

const VALID_METHODS = ['UPI_DEMO', 'CARD_DEMO', 'NETBANKING_DEMO'] as const

export async function GET() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (access.role !== 'STUDENT') {
    return NextResponse.json({ error: 'Student access required.' }, { status: 403 })
  }

  const student = await getLinkedStudent(access.userId, access.institutionId)
  if (!student) return NextResponse.json({ payments: [] })

  const rows = await db
    .select({
      id: payments.id,
      serviceId: payments.serviceId,
      serviceName: services.name,
      amountCents: payments.amountCents,
      currency: payments.currency,
      paymentMethod: payments.paymentMethod,
      referenceNo: payments.referenceNo,
      status: payments.status,
      paidAt: payments.paidAt,
    })
    .from(payments)
    .innerJoin(services, eq(payments.serviceId, services.id))
    .where(and(eq(payments.studentId, student.id), eq(payments.institutionId, access.institutionId)))
    .orderBy(desc(payments.paidAt))
    .limit(50)

  return NextResponse.json({ payments: rows })
}

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (access.role !== 'STUDENT') {
    return NextResponse.json({ error: 'Student access required.' }, { status: 403 })
  }

  const student = await getLinkedStudent(access.userId, access.institutionId)
  if (!student || student.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'An active linked student identity is required.' }, { status: 403 })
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

  const serviceId = typeof body.serviceId === 'string' ? body.serviceId : ''
  const paymentMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod : 'UPI_DEMO'

  if (!/^[0-9a-f-]{36}$/i.test(serviceId) || !VALID_METHODS.includes(paymentMethod as (typeof VALID_METHODS)[number])) {
    return NextResponse.json({ error: 'Choose a valid service and payment method.' }, { status: 400 })
  }

  const [service] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.institutionId, access.institutionId), eq(services.active, true)))
    .limit(1)

  if (!service) {
    return NextResponse.json({ error: 'Selected service is unavailable.' }, { status: 404 })
  }

  const amountCents = service.requiresPayment ? Math.max(service.feeCents, 100) : 0
  const referenceNo = `OC-PAY-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const paymentRes = await client.query(
      `INSERT INTO payments (
         institution_id, student_id, service_id, amount_cents, currency,
         payment_method, reference_no, status, recorded_by_user_id, paid_at
       )
       VALUES ($1,$2,$3,$4,'INR',$5,$6,'PAID',$7,now())
       RETURNING id, reference_no AS "referenceNo", amount_cents AS "amountCents", paid_at AS "paidAt"`,
      [
        access.institutionId,
        student.id,
        service.id,
        amountCents,
        paymentMethod,
        referenceNo,
        access.userId,
      ],
    )

    // Automatically activate the student's service permission for 180 days
    const permRes = await client.query(
      `INSERT INTO student_permissions (student_id, service_id, status, valid_from, valid_until, granted_by_user_id, updated_at)
       VALUES ($1, $2, 'ACTIVE', now(), now() + interval '180 days', $3, now())
       ON CONFLICT (student_id, service_id)
       DO UPDATE SET status = 'ACTIVE', valid_from = now(), valid_until = now() + interval '180 days', granted_by_user_id = $3, updated_at = now()
       RETURNING valid_until AS "validUntil"`,
      [student.id, service.id, access.userId],
    )

    await client.query('COMMIT')
    return NextResponse.json(
      {
        payment: {
          ...paymentRes.rows[0],
          serviceName: service.name,
          status: 'PAID',
          validUntil: permRes.rows[0].validUntil,
        },
      },
      { status: 201 },
    )
  } catch {
    await client.query('ROLLBACK')
    return NextResponse.json({ error: 'Payment could not be processed.' }, { status: 500 })
  } finally {
    client.release()
  }
}
