import { NextResponse } from 'next/server'
import { getCampusAccess } from '@/lib/campus-access'
import { pool } from '@/lib/db'
import { linkStudentByEmail, linkStudentByEnrollmentAndCode } from '@/lib/student-linking'

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Campus access required.' }, { status: 401 })
  if (access.role !== 'STUDENT') {
    return NextResponse.json({ error: 'Only student accounts can link a student record.' }, { status: 403 })
  }

  let body: Record<string, unknown> = {}
  try {
    const parsed = await request.json()
    if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>
  } catch {
    body = {}
  }

  const enrollmentNo = typeof body.enrollmentNo === 'string' ? body.enrollmentNo : ''
  const linkCode = typeof body.linkCode === 'string' ? body.linkCode : ''

  if (enrollmentNo.trim() || linkCode.trim()) {
    const result = await linkStudentByEnrollmentAndCode(
      pool,
      access.userId,
      access.institutionId,
      enrollmentNo,
      linkCode,
    )
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }
    return NextResponse.json({ linked: true, studentId: result.studentId })
  }

  const emailResult = await linkStudentByEmail(pool, access.userId, access.email, access.institutionId)
  if (!emailResult.linked) {
    return NextResponse.json(
      {
        error:
          'No unlinked student record matched your account email. Enter your Enrollment ID and Verification Code from your administrator.',
      },
      { status: 404 },
    )
  }
  return NextResponse.json({ linked: true, studentId: emailResult.studentId })
}
