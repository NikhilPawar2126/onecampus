import { createHash, randomBytes } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess } from '@/lib/campus-access'
import { db } from '@/lib/db'
import { qrTokens, students } from '@/lib/db/schema'

export async function POST() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Campus access required.' }, { status: 401 })
  if (access.role !== 'STUDENT') return NextResponse.json({ error: 'Student access required.' }, { status: 403 })
  const [student] = await db.select({ id: students.id, status: students.status }).from(students).where(and(eq(students.userId, access.userId), eq(students.institutionId, access.institutionId))).limit(1)
  if (!student || student.status !== 'ACTIVE') return NextResponse.json({ error: 'No active student identity is linked to this account.' }, { status: 404 })
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const expiresAt = new Date(Date.now() + 30_000)
  await db.insert(qrTokens).values({ studentId: student.id, tokenHash, expiresAt })
  return NextResponse.json({ token, expiresAt: expiresAt.toISOString() }, { headers: { 'Cache-Control': 'no-store, private' } })
}
