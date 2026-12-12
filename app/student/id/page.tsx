import './student-qr.css'
import { createHash, randomBytes } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getCampusAccess } from '@/lib/campus-access'
import { db } from '@/lib/db'
import { departments, qrTokens, students } from '@/lib/db/schema'
import { StudentQr } from '@/components/campus/student-qr'

export default async function StudentIdPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const access = await getCampusAccess()
  if (!access || access.role !== 'STUDENT') redirect('/access-pending')
  const [student] = await db
    .select({
      id: students.id,
      fullName: students.fullName,
      enrollmentNo: students.enrollmentNo,
      department: departments.name,
      course: students.course,
      semester: students.semester,
      status: students.status,
      photoData: students.photoData,
    })
    .from(students)
    .leftJoin(departments, eq(students.departmentId, departments.id))
    .where(and(eq(students.userId, access.userId), eq(students.institutionId, access.institutionId)))
    .limit(1)

  if (!student || student.status !== 'ACTIVE') redirect('/access-pending')

  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const expiresAt = new Date(Date.now() + 30_000)
  await db.insert(qrTokens).values({ studentId: student.id, tokenHash, expiresAt })

  return (
    <StudentQr
      initial={{ token, expiresAt: expiresAt.toISOString() }}
      student={{
        fullName: student.fullName,
        enrollmentNo: student.enrollmentNo,
        department: student.department ?? 'Undeclared',
        course: student.course,
        semester: student.semester,
        photoUrl: student.photoData ? `/api/students/${student.id}/photo` : null,
      }}
    />
  )
}
