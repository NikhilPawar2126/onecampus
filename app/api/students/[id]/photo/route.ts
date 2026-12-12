import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, isAdminRole } from '@/lib/campus-access'
import { db } from '@/lib/db'
import { students } from '@/lib/db/schema'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await context.params
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid student ID.' }, { status: 400 })
  }

  const [student] = await db
    .select({
      id: students.id,
      userId: students.userId,
      photoData: students.photoData,
    })
    .from(students)
    .where(and(eq(students.id, id), eq(students.institutionId, access.institutionId)))
    .limit(1)

  if (!student || !student.photoData) {
    return NextResponse.json({ error: 'Photo not found.' }, { status: 404 })
  }

  // Students can only view their own official photo; staff & admins in the same institution can view for verification
  if (access.role === 'STUDENT' && student.userId !== access.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  if (!isAdminRole(access.role) && access.role === 'STUDENT' && student.userId !== access.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/.exec(student.photoData)
  if (!match) {
    return NextResponse.json({ error: 'Invalid stored photo.' }, { status: 500 })
  }

  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1]
  const buffer = Buffer.from(match[2], 'base64')

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Cache-Control': 'private, no-store',
    },
  })
}
