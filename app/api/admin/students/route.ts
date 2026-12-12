import { and, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, isAdminRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { departments, students } from '@/lib/db/schema'
import {
  generateLinkCode,
  grantDefaultServicesForStudent,
  linkStudentByEmail,
  validatePhotoDataUrl,
} from '@/lib/student-linking'

export async function GET() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!isAdminRole(access.role)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  const rows = await db
    .select({
      id: students.id,
      userId: students.userId,
      enrollmentNo: students.enrollmentNo,
      fullName: students.fullName,
      email: students.email,
      department: departments.name,
      departmentCode: departments.code,
      course: students.course,
      semester: students.semester,
      status: students.status,
      linkCode: students.linkCode,
      linkedAt: students.linkedAt,
      hasPhoto: students.photoData,
    })
    .from(students)
    .leftJoin(departments, eq(students.departmentId, departments.id))
    .where(eq(students.institutionId, access.institutionId))
    .orderBy(desc(students.createdAt))
    .limit(200)

  return NextResponse.json({
    students: rows.map((row) => ({
      id: row.id,
      enrollmentNo: row.enrollmentNo,
      fullName: row.fullName,
      email: row.email,
      department: row.department ?? 'Undeclared',
      departmentCode: row.departmentCode ?? 'CSE',
      course: row.course,
      semester: row.semester,
      status: row.status,
      linked: Boolean(row.userId),
      linkCode: row.linkCode,
      photoUrl: row.hasPhoto ? `/api/students/${row.id}/photo` : null,
    })),
  })
}

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!isAdminRole(access.role)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid student details.' }, { status: 400 })
  }

  const input = body as Record<string, unknown>
  const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const course = typeof input.course === 'string' ? input.course.trim() : ''
  const departmentCode = typeof input.departmentCode === 'string' ? input.departmentCode.trim().toUpperCase() : ''
  const semester = Number(input.semester)

  if (
    fullName.length < 2 ||
    fullName.length > 120 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    course.length < 2 ||
    course.length > 80 ||
    !Number.isInteger(semester) ||
    semester < 1 ||
    semester > 12 ||
    !['CSE', 'ECE', 'ME', 'BIZ'].includes(departmentCode)
  ) {
    return NextResponse.json(
      { error: 'Check the name, email, course, semester and department.' },
      { status: 400 },
    )
  }

  const photoCheck = validatePhotoDataUrl(input.photoData)
  if (!photoCheck.ok) {
    return NextResponse.json({ error: photoCheck.error }, { status: 400 })
  }

  const [department] = await db
    .select({ id: departments.id })
    .from(departments)
    .where(and(eq(departments.institutionId, access.institutionId), eq(departments.code, departmentCode)))
    .limit(1)
  if (!department) {
    return NextResponse.json({ error: 'That department is not available.' }, { status: 400 })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [271826])
    const year = new Date().getFullYear()
    const next = await client.query(
      "SELECT COALESCE(MAX(split_part(enrollment_no, '-', 3)::int), 0) + 1 AS value FROM students WHERE institution_id = $1 AND enrollment_no LIKE $2",
      [access.institutionId, `NIT-${year}-%`],
    )
    const enrollmentNo = `NIT-${year}-${String(next.rows[0].value).padStart(4, '0')}`
    const linkCode = generateLinkCode()

    const inserted = await client.query(
      `INSERT INTO students (
         institution_id, enrollment_no, full_name, email, department_id,
         course, semester, admission_year, photo_data, link_code
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id, enrollment_no AS "enrollmentNo", full_name AS "fullName", email, link_code AS "linkCode"`,
      [
        access.institutionId,
        enrollmentNo,
        fullName,
        email,
        department.id,
        course,
        semester,
        year,
        photoCheck.data,
        linkCode,
      ],
    )
    const createdStudent = inserted.rows[0] as {
      id: string
      enrollmentNo: string
      fullName: string
      email: string
      linkCode: string
    }

    // Grant default included campus services immediately
    await grantDefaultServicesForStudent(client, createdStudent.id, access.institutionId, access.userId)

    // Auto-link if a STUDENT user with matching email already signed up
    let linked = false
    const existingUser = await client.query(
      `SELECT u.id, cu.role, cu.active
       FROM "user" u
       LEFT JOIN campus_users cu ON cu.user_id = u.id AND cu.institution_id = $2
       WHERE lower(u.email) = $1
       LIMIT 1`,
      [email, access.institutionId],
    )
    if (existingUser.rowCount) {
      const target = existingUser.rows[0]
      if (!target.role) {
        await client.query(
          `INSERT INTO campus_users (user_id, institution_id, role, active)
           VALUES ($1, $2, 'STUDENT', true)
           ON CONFLICT (user_id) DO NOTHING`,
          [target.id, access.institutionId],
        )
      }
      const linkRes = await linkStudentByEmail(client, target.id, email, access.institutionId)
      linked = linkRes.linked
    }

    await client.query('COMMIT')
    return NextResponse.json(
      {
        student: {
          ...createdStudent,
          linked,
          photoUrl: photoCheck.data ? `/api/students/${createdStudent.id}/photo` : null,
        },
      },
      { status: 201 },
    )
  } catch (error) {
    await client.query('ROLLBACK')
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
      return NextResponse.json(
        { error: 'A student with that email or enrollment ID already exists.' },
        { status: 409 },
      )
    }
    return NextResponse.json({ error: 'Student could not be saved. Please try again.' }, { status: 500 })
  } finally {
    client.release()
  }
}
