import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, isAdminRole } from '@/lib/campus-access'
import { db } from '@/lib/db'
import { services } from '@/lib/db/schema'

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
    return NextResponse.json({ error: 'Invalid service ID.' }, { status: 400 })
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

  const updates: Partial<typeof services.$inferInsert> = {}
  if (typeof body.active === 'boolean') updates.active = body.active
  if (typeof body.requiresPayment === 'boolean') updates.requiresPayment = body.requiresPayment
  if (body.feeRupees !== undefined) {
    const rupees = Number(body.feeRupees)
    if (!Number.isFinite(rupees) || rupees < 0) {
      return NextResponse.json({ error: 'Fee must be zero or positive.' }, { status: 400 })
    }
    updates.feeCents = Math.round(rupees * 100)
  }

  if (Object.keys(updates).length > 0) {
    await db
      .update(services)
      .set(updates)
      .where(and(eq(services.id, id), eq(services.institutionId, access.institutionId)))
  }

  return NextResponse.json({ ok: true })
}
