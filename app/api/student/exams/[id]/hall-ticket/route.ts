import { and, eq } from 'drizzle-orm'
import QRCode from 'qrcode'
import { NextResponse } from 'next/server'
import { getCampusAccess, getLinkedStudent } from '@/lib/campus-access'
import { db } from '@/lib/db'
import { departments, examRegistrations, exams, examSubjects } from '@/lib/db/schema'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (access.role !== 'STUDENT') {
    return NextResponse.json({ error: 'Student access required.' }, { status: 403 })
  }

  const student = await getLinkedStudent(access.userId, access.institutionId)
  if (!student || student.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Active linked student identity required.' }, { status: 404 })
  }

  const { id: examId } = await context.params
  if (!/^[0-9a-f-]{36}$/i.test(examId)) {
    return NextResponse.json({ error: 'Invalid exam ID.' }, { status: 400 })
  }

  const [reg] = await db
    .select()
    .from(examRegistrations)
    .where(
      and(
        eq(examRegistrations.examId, examId),
        eq(examRegistrations.studentId, student.id),
        eq(examRegistrations.institutionId, access.institutionId),
      ),
    )
    .limit(1)

  if (!reg) {
    return NextResponse.json({ error: 'Hall ticket has not been issued for this exam yet.' }, { status: 404 })
  }

  const [exam] = await db
    .select({
      id: exams.id,
      title: exams.title,
      academicTerm: exams.academicTerm,
      semester: exams.semester,
      startsOn: exams.startsOn,
      endsOn: exams.endsOn,
    })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.institutionId, access.institutionId)))
    .limit(1)

  if (!exam) {
    return NextResponse.json({ error: 'Exam not found.' }, { status: 404 })
  }

  const [dept] = student.departmentId
    ? await db.select({ name: departments.name }).from(departments).where(eq(departments.id, student.departmentId)).limit(1)
    : []

  const subjects = await db
    .select({
      subjectCode: examSubjects.subjectCode,
      subjectName: examSubjects.subjectName,
      examDate: examSubjects.examDate,
      startTime: examSubjects.startTime,
      endTime: examSubjects.endTime,
      roomNo: examSubjects.roomNo,
    })
    .from(examSubjects)
    .where(eq(examSubjects.examId, examId))
    .orderBy(examSubjects.examDate, examSubjects.startTime)

  const qrDataUrl = await QRCode.toDataURL(reg.qrToken, {
    width: 220,
    margin: 1,
    color: { dark: '#17243D', light: '#FFFFFF' },
  })

  return NextResponse.json(
    {
      hallTicket: {
        institution: access.institution,
        hallTicketNo: reg.hallTicketNo,
        seatNumber: reg.seatNumber,
        eligible: reg.eligible,
        issuedAt: reg.issuedAt.toISOString(),
        qrToken: reg.qrToken,
        qrDataUrl,
        student: {
          fullName: student.fullName,
          enrollmentNo: student.enrollmentNo,
          course: student.course,
          semester: student.semester,
          department: dept?.name ?? 'Undeclared',
          photoData: student.photoData,
        },
        exam,
        subjects,
      },
    },
    { headers: { 'Cache-Control': 'no-store, private' } },
  )
}
