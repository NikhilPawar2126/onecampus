import { randomBytes } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, getLinkedStudent, isAdminRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { departments, examAttendance, examRegistrations, exams, examSubjects, students } from '@/lib/db/schema'

function canManageExams(role: string) {
  return isAdminRole(role) || role === 'EXAM_ADMIN' || role === 'EXAM_SUPERVISOR'
}

export async function GET() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  const examList = await db
    .select({
      id: exams.id,
      title: exams.title,
      academicTerm: exams.academicTerm,
      departmentId: exams.departmentId,
      departmentName: departments.name,
      semester: exams.semester,
      startsOn: exams.startsOn,
      endsOn: exams.endsOn,
      active: exams.active,
    })
    .from(exams)
    .leftJoin(departments, eq(exams.departmentId, departments.id))
    .where(eq(exams.institutionId, access.institutionId))
    .orderBy(desc(exams.createdAt))

  const subjects = await db
    .select({
      id: examSubjects.id,
      examId: examSubjects.examId,
      subjectCode: examSubjects.subjectCode,
      subjectName: examSubjects.subjectName,
      examDate: examSubjects.examDate,
      startTime: examSubjects.startTime,
      endTime: examSubjects.endTime,
      roomNo: examSubjects.roomNo,
    })
    .from(examSubjects)
    .innerJoin(exams, eq(examSubjects.examId, exams.id))
    .where(eq(exams.institutionId, access.institutionId))
    .orderBy(examSubjects.examDate, examSubjects.startTime)

  if (canManageExams(access.role)) {
    const [registrations, attendance] = await Promise.all([
      db
        .select({
          id: examRegistrations.id,
          examId: examRegistrations.examId,
          studentId: examRegistrations.studentId,
          studentName: students.fullName,
          enrollmentNo: students.enrollmentNo,
          hallTicketNo: examRegistrations.hallTicketNo,
          seatNumber: examRegistrations.seatNumber,
          eligible: examRegistrations.eligible,
          qrToken: examRegistrations.qrToken,
          issuedAt: examRegistrations.issuedAt,
        })
        .from(examRegistrations)
        .innerJoin(students, eq(examRegistrations.studentId, students.id))
        .where(eq(examRegistrations.institutionId, access.institutionId))
        .orderBy(examRegistrations.hallTicketNo)
        .limit(200),
      db
        .select({
          id: examAttendance.id,
          examId: examAttendance.examId,
          subjectId: examAttendance.subjectId,
          subjectCode: examSubjects.subjectCode,
          subjectName: examSubjects.subjectName,
          studentName: students.fullName,
          enrollmentNo: students.enrollmentNo,
          hallTicketNo: examAttendance.hallTicketNo,
          status: examAttendance.status,
          markedAt: examAttendance.markedAt,
        })
        .from(examAttendance)
        .innerJoin(examSubjects, eq(examAttendance.subjectId, examSubjects.id))
        .innerJoin(students, eq(examAttendance.studentId, students.id))
        .where(eq(examAttendance.institutionId, access.institutionId))
        .orderBy(desc(examAttendance.markedAt))
        .limit(200),
    ])

    return NextResponse.json({ exams: examList, subjects, registrations, attendance })
  }

  if (access.role === 'STUDENT') {
    const student = await getLinkedStudent(access.userId, access.institutionId)
    if (!student) {
      return NextResponse.json({ exams: examList, subjects, registrations: [], attendance: [] })
    }

    const [myRegs, myAttendance] = await Promise.all([
      db
        .select({
          id: examRegistrations.id,
          examId: examRegistrations.examId,
          hallTicketNo: examRegistrations.hallTicketNo,
          seatNumber: examRegistrations.seatNumber,
          eligible: examRegistrations.eligible,
          qrToken: examRegistrations.qrToken,
          issuedAt: examRegistrations.issuedAt,
        })
        .from(examRegistrations)
        .where(
          and(
            eq(examRegistrations.institutionId, access.institutionId),
            eq(examRegistrations.studentId, student.id),
          ),
        ),
      db
        .select({
          id: examAttendance.id,
          examId: examAttendance.examId,
          subjectId: examAttendance.subjectId,
          subjectCode: examSubjects.subjectCode,
          subjectName: examSubjects.subjectName,
          hallTicketNo: examAttendance.hallTicketNo,
          status: examAttendance.status,
          markedAt: examAttendance.markedAt,
        })
        .from(examAttendance)
        .innerJoin(examSubjects, eq(examAttendance.subjectId, examSubjects.id))
        .where(
          and(
            eq(examAttendance.institutionId, access.institutionId),
            eq(examAttendance.studentId, student.id),
          ),
        )
        .orderBy(desc(examAttendance.markedAt)),
    ])

    return NextResponse.json({ exams: examList, subjects, registrations: myRegs, attendance: myAttendance })
  }

  return NextResponse.json({ exams: examList, subjects, registrations: [], attendance: [] })
}

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!canManageExams(access.role)) {
    return NextResponse.json({ error: 'Exam admin or supervisor access required.' }, { status: 403 })
  }

  let body: Record<string, unknown>
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object') return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
    body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  const action = typeof body.action === 'string' ? body.action : ''

  if (action === 'CREATE_EXAM') {
    if (!isAdminRole(access.role) && access.role !== 'EXAM_ADMIN') {
      return NextResponse.json({ error: 'Exam Admin or Administrator access required.' }, { status: 403 })
    }
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    const academicTerm = typeof body.academicTerm === 'string' && body.academicTerm.trim() ? body.academicTerm.trim() : 'Spring 2026'
    const departmentCode = typeof body.departmentCode === 'string' ? body.departmentCode.trim().toUpperCase() : ''
    const semester = Number(body.semester ?? 4)
    const startsOn = typeof body.startsOn === 'string' ? body.startsOn : ''
    const endsOn = typeof body.endsOn === 'string' ? body.endsOn : startsOn
    const subjectsInput = Array.isArray(body.subjects) ? body.subjects : []

    if (title.length < 3 || !startsOn || !Number.isInteger(semester) || semester < 1 || semester > 12) {
      return NextResponse.json({ error: 'Enter exam title, semester, and dates.' }, { status: 400 })
    }

    let departmentId: string | null = null
    if (departmentCode) {
      const [dept] = await db
        .select({ id: departments.id })
        .from(departments)
        .where(and(eq(departments.institutionId, access.institutionId), eq(departments.code, departmentCode)))
        .limit(1)
      departmentId = dept?.id ?? null
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const examRes = await client.query(
        `INSERT INTO exams (institution_id, title, academic_term, department_id, semester, starts_on, ends_on, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true) RETURNING id`,
        [access.institutionId, title, academicTerm, departmentId, semester, startsOn, endsOn],
      )
      const examId = examRes.rows[0].id as string

      for (const rawSubj of subjectsInput) {
        if (!rawSubj || typeof rawSubj !== 'object') continue
        const s = rawSubj as Record<string, unknown>
        const subjectCode = typeof s.subjectCode === 'string' ? s.subjectCode.trim().toUpperCase() : ''
        const subjectName = typeof s.subjectName === 'string' ? s.subjectName.trim() : ''
        const examDate = typeof s.examDate === 'string' && s.examDate ? s.examDate : startsOn
        const startTime = typeof s.startTime === 'string' && s.startTime ? s.startTime : '09:30'
        const endTime = typeof s.endTime === 'string' && s.endTime ? s.endTime : '12:30'
        const roomNo = typeof s.roomNo === 'string' && s.roomNo ? s.roomNo.trim() : 'Exam Hall A'
        if (subjectCode && subjectName) {
          await client.query(
            `INSERT INTO exam_subjects (exam_id, subject_code, subject_name, exam_date, start_time, end_time, room_no)
             VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (exam_id, subject_code) DO NOTHING`,
            [examId, subjectCode, subjectName, examDate, startTime, endTime, roomNo],
          )
        }
      }

      await client.query('COMMIT')
      return NextResponse.json({ examId }, { status: 201 })
    } catch {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'Exam could not be created.' }, { status: 500 })
    } finally {
      client.release()
    }
  }

  if (action === 'ENROLL_STUDENTS') {
    if (!isAdminRole(access.role) && access.role !== 'EXAM_ADMIN') {
      return NextResponse.json({ error: 'Exam Admin or Administrator access required.' }, { status: 403 })
    }
    const examId = typeof body.examId === 'string' ? body.examId : ''
    const enrollmentNo = typeof body.enrollmentNo === 'string' ? body.enrollmentNo.trim().toUpperCase() : ''
    if (!/^[0-9a-f-]{36}$/i.test(examId)) {
      return NextResponse.json({ error: 'Select a valid exam.' }, { status: 400 })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const examRes = await client.query(
        `SELECT id, department_id, semester FROM exams WHERE id = $1 AND institution_id = $2 LIMIT 1`,
        [examId, access.institutionId],
      )
      if (!examRes.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Exam not found.' }, { status: 404 })
      }
      const exam = examRes.rows[0]

      const targetStudents = enrollmentNo
        ? await client.query(
            `SELECT id, enrollment_no FROM students WHERE institution_id = $1 AND upper(enrollment_no) = $2 AND status = 'ACTIVE'`,
            [access.institutionId, enrollmentNo],
          )
        : await client.query(
            `SELECT id, enrollment_no FROM students
             WHERE institution_id = $1 AND status = 'ACTIVE'
               AND ($2::uuid IS NULL OR department_id = $2)
               AND semester = $3
             ORDER BY enrollment_no ASC`,
            [access.institutionId, exam.department_id, exam.semester],
          )

      let issuedCount = 0
      const existingCountRes = await client.query(
        `SELECT count(*)::int AS cnt FROM exam_registrations WHERE exam_id = $1`,
        [examId],
      )
      let seq = Number(existingCountRes.rows[0].cnt)

      for (const st of targetStudents.rows) {
        seq += 1
        const hallTicketNo = `HT-${examId.slice(0, 4).toUpperCase()}-${st.enrollment_no}`
        const seatNumber = `S-${String(seq).padStart(3, '0')}`
        const qrToken = `OC-HT-${randomBytes(16).toString('base64url')}`
        const ins = await client.query(
          `INSERT INTO exam_registrations (institution_id, exam_id, student_id, hall_ticket_no, seat_number, eligible, qr_token)
           VALUES ($1,$2,$3,$4,$5,true,$6)
           ON CONFLICT (exam_id, student_id) DO NOTHING
           RETURNING id`,
          [access.institutionId, examId, st.id, hallTicketNo, seatNumber, qrToken],
        )
        if (ins.rowCount) issuedCount += 1
      }

      await client.query('COMMIT')
      return NextResponse.json({ ok: true, issuedCount }, { status: 201 })
    } catch {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'Could not issue hall tickets.' }, { status: 500 })
    } finally {
      client.release()
    }
  }

  if (action === 'MARK_ATTENDANCE') {
    const subjectId = typeof body.subjectId === 'string' ? body.subjectId : ''
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : ''
    const status = typeof body.status === 'string' ? body.status.toUpperCase() : 'PRESENT'

    if (!/^[0-9a-f-]{36}$/i.test(subjectId) || !identifier || !['PRESENT', 'ABSENT', 'MALPRACTICE'].includes(status)) {
      return NextResponse.json({ error: 'Select subject, enter Hall Ticket / QR / Enrollment ID, and status.' }, { status: 400 })
    }

    const subjRes = await pool.query(
      `SELECT es.id, es.exam_id, es.subject_code, es.subject_name
       FROM exam_subjects es
       JOIN exams e ON e.id = es.exam_id
       WHERE es.id = $1 AND e.institution_id = $2
       LIMIT 1`,
      [subjectId, access.institutionId],
    )
    if (!subjRes.rowCount) {
      return NextResponse.json({ error: 'Exam subject not found.' }, { status: 404 })
    }
    const subj = subjRes.rows[0]

    // Support scanning Hall Ticket QR token, Hall Ticket No, or Enrollment No
    const regRes = await pool.query(
      `SELECT er.student_id, er.hall_ticket_no, er.eligible, er.seat_number,
              s.full_name, s.enrollment_no, (s.photo_data IS NOT NULL) AS has_photo
       FROM exam_registrations er
       JOIN students s ON s.id = er.student_id
       WHERE er.exam_id = $1
         AND er.institution_id = $2
         AND (
           er.qr_token = $3
           OR upper(er.hall_ticket_no) = upper($3)
           OR upper(s.enrollment_no) = upper($3)
         )
       LIMIT 1`,
      [subj.exam_id, access.institutionId, identifier],
    )
    if (!regRes.rowCount) {
      return NextResponse.json(
        { error: 'No issued hall ticket found for this student in this examination.' },
        { status: 404 },
      )
    }
    const reg = regRes.rows[0]
    if (!reg.eligible) {
      return NextResponse.json({ error: 'Student is marked ineligible for this examination.' }, { status: 403 })
    }

    await pool.query(
      `INSERT INTO exam_attendance (institution_id, exam_id, subject_id, student_id, hall_ticket_no, status, marked_by_user_id, marked_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,now())
       ON CONFLICT (subject_id, student_id)
       DO UPDATE SET status = $6, marked_by_user_id = $7, marked_at = now()`,
      [access.institutionId, subj.exam_id, subjectId, reg.student_id, reg.hall_ticket_no, status, access.userId],
    )

    return NextResponse.json({
      ok: true,
      attendance: {
        studentName: reg.full_name,
        enrollmentNo: reg.enrollment_no,
        hallTicketNo: reg.hall_ticket_no,
        seatNumber: reg.seat_number,
        subjectCode: subj.subject_code,
        status,
        photoUrl: reg.has_photo ? `/api/students/${reg.student_id}/photo` : null,
      },
    })
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 })
}
