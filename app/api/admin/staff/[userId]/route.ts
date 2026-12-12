import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { CAMPUS_ROLES, getCampusAccess, isAdminRole } from '@/lib/campus-access'
import { db } from '@/lib/db'
import { campusUsers } from '@/lib/db/schema'

const UPDATABLE_ROLES: readonly string[] = CAMPUS_ROLES.filter((r) => r !== 'SUPER_ADMIN')

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!isAdminRole(access.role)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  const { userId } = await context.params
  if (!userId) return NextResponse.json({ error: 'Invalid staff ID.' }, { status: 400 })
  if (userId === access.userId) {
    return NextResponse.json({ error: 'You cannot modify your own role or active state.' }, { status: 400 })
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

  const [target] = await db
    .select()
    .from(campusUsers)
    .where(and(eq(campusUsers.userId, userId), eq(campusUsers.institutionId, access.institutionId)))
    .limit(1)

  if (!target) {
    return NextResponse.json({ error: 'Staff account not found.' }, { status: 404 })
  }
  if (target.role === 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Super Admin accounts cannot be altered.' }, { status: 403 })
  }

  const updates: Partial<typeof campusUsers.$inferInsert> = {}
  if (typeof body.role === 'string') {
    if (!UPDATABLE_ROLES.includes(body.role)) {
      return NextResponse.json({ error: 'Invalid role.' }, { status: 400 })
    }
    if (body.role === 'ADMIN' && access.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Only Super Admin can assign Administrator role.' }, { status: 403 })
    }
    updates.role = body.role
  }
  if (typeof body.active === 'boolean') {
    updates.active = body.active
  }

  if (Object.keys(updates).length > 0) {
    await db
      .update(campusUsers)
      .set(updates)
      .where(and(eq(campusUsers.userId, userId), eq(campusUsers.institutionId, access.institutionId)))
  }

  return NextResponse.json({ ok: true })
}
