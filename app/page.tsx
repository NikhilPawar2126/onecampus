import { and, count, desc, eq, gte, sql } from 'drizzle-orm'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { isAdminRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import {
  accessLogs,
  campusEvents,
  campusUsers,
  departments,
  institutions,
  services,
  studentPermissions,
  students,
} from '@/lib/db/schema'
import { linkStudentByEmail } from '@/lib/student-linking'
import { Portal, type PortalData } from '@/components/campus/portal'

export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')

  const [account] = await db
    .select({
      role: campusUsers.role,
      institutionId: campusUsers.institutionId,
      institution: institutions.name,
    })
    .from(campusUsers)
    .innerJoin(institutions, eq(campusUsers.institutionId, institutions.id))
    .where(and(eq(campusUsers.userId, session.user.id), eq(campusUsers.active, true)))
    .limit(1)

  if (!account) redirect('/access-pending')

  const role = account.role as PortalData['role']
  const isAdmin = isAdminRole(role)
  const isStudent = role === 'STUDENT'

  if (isStudent) {
    await linkStudentByEmail(pool, session.user.id, session.user.email, account.institutionId)
  }

  const [studentRecord] = isStudent
    ? await db
        .select({
          id: students.id,
          enrollmentNo: students.enrollmentNo,
          fullName: students.fullName,
          email: students.email,
          department: departments.name,
          departmentCode: departments.code,
          course: students.course,
          semester: students.semester,
          status: students.status,
          photoData: students.photoData,
          userId: students.userId,
          linkCode: students.linkCode,
        })
        .from(students)
        .leftJoin(departments, eq(students.departmentId, departments.id))
        .where(and(eq(students.userId, session.user.id), eq(students.institutionId, account.institutionId)))
        .limit(1)
    : []

  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)

  const [
    studentCount,
    activeStudentCount,
    staffCount,
    activeServiceCount,
    entryCount,
    exitCount,
    eventCount,
  ] = isAdmin
    ? await Promise.all([
        db.select({ value: count() }).from(students).where(eq(students.institutionId, account.institutionId)),
        db
          .select({ value: count() })
          .from(students)
          .where(and(eq(students.institutionId, account.institutionId), eq(students.status, 'ACTIVE'))),
        db
          .select({ value: count() })
          .from(campusUsers)
          .where(and(eq(campusUsers.institutionId, account.institutionId), sql`${campusUsers.role} <> 'STUDENT'`)),
        db
          .select({ value: count() })
          .from(services)
          .where(and(eq(services.institutionId, account.institutionId), eq(services.active, true))),
        db
          .select({ value: count() })
          .from(accessLogs)
          .where(
            and(
              eq(accessLogs.institutionId, account.institutionId),
              eq(accessLogs.eventType, 'ENTRY'),
              gte(accessLogs.createdAt, todayStart),
            ),
          ),
        db
          .select({ value: count() })
          .from(accessLogs)
          .where(
            and(
              eq(accessLogs.institutionId, account.institutionId),
              eq(accessLogs.eventType, 'EXIT'),
              gte(accessLogs.createdAt, todayStart),
            ),
          ),
        db
          .select({ value: count() })
          .from(campusEvents)
          .where(
            and(
              eq(campusEvents.institutionId, account.institutionId),
              eq(campusEvents.active, true),
              gte(campusEvents.startsAt, new Date()),
            ),
          ),
      ])
    : !isStudent
      ? await Promise.all([
          Promise.resolve([{ value: 0 }]),
          Promise.resolve([{ value: 0 }]),
          Promise.resolve([{ value: 0 }]),
          db
            .select({ value: count() })
            .from(services)
            .where(and(eq(services.institutionId, account.institutionId), eq(services.active, true))),
          db
            .select({ value: count() })
            .from(accessLogs)
            .where(
              and(
                eq(accessLogs.institutionId, account.institutionId),
                eq(accessLogs.staffUserId, session.user.id),
                eq(accessLogs.eventType, 'ENTRY'),
                gte(accessLogs.createdAt, todayStart),
              ),
            ),
          db
            .select({ value: count() })
            .from(accessLogs)
            .where(
              and(
                eq(accessLogs.institutionId, account.institutionId),
                eq(accessLogs.staffUserId, session.user.id),
                eq(accessLogs.eventType, 'EXIT'),
                gte(accessLogs.createdAt, todayStart),
              ),
            ),
          db
            .select({ value: count() })
            .from(campusEvents)
            .where(
              and(
                eq(campusEvents.institutionId, account.institutionId),
                eq(campusEvents.active, true),
                gte(campusEvents.startsAt, new Date()),
              ),
            ),
        ])
      : [
          [{ value: 0 }],
          [{ value: 0 }],
          [{ value: 0 }],
          [{ value: 0 }],
          [{ value: 0 }],
          [{ value: 0 }],
          [{ value: 0 }],
        ]

  // Role-scoped queries — students and staff never receive unauthorized student records
  const [studentRows, staffRows, serviceRows, permissionRows, eventRows, logs, chartRows, insideRows] =
    await Promise.all([
      isAdmin
        ? db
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
              photoData: students.photoData,
            })
            .from(students)
            .leftJoin(departments, eq(students.departmentId, departments.id))
            .where(eq(students.institutionId, account.institutionId))
            .orderBy(desc(students.createdAt))
            .limit(200)
        : Promise.resolve([]),
      isAdmin
        ? pool.query(
            `SELECT cu.user_id AS "userId", u.name, u.email, cu.role, cu.active, cu.created_at AS "createdAt"
             FROM campus_users cu
             JOIN "user" u ON u.id = cu.user_id
             WHERE cu.institution_id = $1 AND cu.role <> 'STUDENT'
             ORDER BY cu.created_at DESC`,
            [account.institutionId],
          )
        : Promise.resolve({ rows: [] }),
      db
        .select({
          id: services.id,
          name: services.name,
          description: services.description,
          category: services.category,
          active: services.active,
          requiresPayment: services.requiresPayment,
          feeCents: services.feeCents,
          allowedRoles: services.allowedRoles,
          trackPresence: services.trackPresence,
        })
        .from(services)
        .where(
          isAdmin
            ? eq(services.institutionId, account.institutionId)
            : and(eq(services.institutionId, account.institutionId), eq(services.active, true)),
        )
        .orderBy(services.name),
      isStudent && studentRecord
        ? db
            .select()
            .from(studentPermissions)
            .where(eq(studentPermissions.studentId, studentRecord.id))
        : Promise.resolve([]),
      db
        .select({
          id: campusEvents.id,
          name: campusEvents.name,
          description: campusEvents.description,
          startsAt: campusEvents.startsAt,
          venue: campusEvents.venue,
          capacity: campusEvents.capacity,
        })
        .from(campusEvents)
        .where(
          and(
            eq(campusEvents.institutionId, account.institutionId),
            eq(campusEvents.active, true),
            gte(campusEvents.startsAt, new Date()),
          ),
        )
        .orderBy(campusEvents.startsAt)
        .limit(10),
      isAdmin
        ? db
            .select({
              id: accessLogs.id,
              student: students.fullName,
              enrollment: students.enrollmentNo,
              service: services.name,
              eventType: accessLogs.eventType,
              result: accessLogs.resultCode,
              createdAt: accessLogs.createdAt,
            })
            .from(accessLogs)
            .innerJoin(students, eq(accessLogs.studentId, students.id))
            .innerJoin(services, eq(accessLogs.serviceId, services.id))
            .where(eq(accessLogs.institutionId, account.institutionId))
            .orderBy(desc(accessLogs.createdAt))
            .limit(12)
        : isStudent
          ? studentRecord
            ? db
                .select({
                  id: accessLogs.id,
                  student: students.fullName,
                  enrollment: students.enrollmentNo,
                  service: services.name,
                  eventType: accessLogs.eventType,
                  result: accessLogs.resultCode,
                  createdAt: accessLogs.createdAt,
                })
                .from(accessLogs)
                .innerJoin(students, eq(accessLogs.studentId, students.id))
                .innerJoin(services, eq(accessLogs.serviceId, services.id))
                .where(
                  and(
                    eq(accessLogs.institutionId, account.institutionId),
                    eq(accessLogs.studentId, studentRecord.id),
                  ),
                )
                .orderBy(desc(accessLogs.createdAt))
                .limit(10)
            : Promise.resolve([])
          : db
              .select({
                id: accessLogs.id,
                student: students.fullName,
                enrollment: students.enrollmentNo,
                service: services.name,
                eventType: accessLogs.eventType,
                result: accessLogs.resultCode,
                createdAt: accessLogs.createdAt,
              })
              .from(accessLogs)
              .innerJoin(students, eq(accessLogs.studentId, students.id))
              .innerJoin(services, eq(accessLogs.serviceId, services.id))
              .where(
                and(
                  eq(accessLogs.institutionId, account.institutionId),
                  eq(accessLogs.staffUserId, session.user.id),
                ),
              )
              .orderBy(desc(accessLogs.createdAt))
              .limit(12),
      isAdmin
        ? db.execute(
            sql`SELECT to_char(day, 'Dy') AS day,
                       COALESCE(count(*) FILTER (WHERE access_logs.event_type = 'ENTRY'), 0)::int AS entries,
                       COALESCE(count(*) FILTER (WHERE access_logs.event_type = 'EXIT'), 0)::int AS exits
                FROM generate_series(current_date - interval '6 days', current_date, interval '1 day') AS day
                LEFT JOIN access_logs
                  ON date_trunc('day', access_logs.created_at) = day
                  AND access_logs.institution_id = ${account.institutionId}
                GROUP BY day
                ORDER BY day`,
          )
        : Promise.resolve({ rows: [] }),
      isAdmin
        ? db.execute(
            sql`SELECT count(*)::int AS inside
                FROM (
                  SELECT DISTINCT ON (al.student_id) al.event_type
                  FROM access_logs al
                  JOIN services sv ON sv.id = al.service_id
                  WHERE al.institution_id = ${account.institutionId}
                    AND sv.track_presence = true
                    AND al.result_code = 'ACCESS_CONFIRMED'
                  ORDER BY al.student_id, al.created_at DESC
                ) latest
                WHERE latest.event_type = 'ENTRY'`,
          )
        : Promise.resolve({ rows: [{ inside: 0 }] }),
    ])

  const permByService = new Map(permissionRows.map((p) => [p.serviceId, p]))
  const nowMs = Date.now()
  const servicesWithStatus = serviceRows.map((svc) => {
    let studentStatus: 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | null = null
    let validUntil: string | null = null
    if (isStudent && studentRecord) {
      const p = permByService.get(svc.id)
      if (!p) {
        studentStatus = 'INACTIVE'
      } else if (p.status === 'ACTIVE') {
        if (p.validUntil && p.validUntil.getTime() <= nowMs) {
          studentStatus = 'EXPIRED'
        } else {
          studentStatus = 'ACTIVE'
        }
        validUntil = p.validUntil ? p.validUntil.toISOString() : null
      } else if (p.status === 'EXPIRED') {
        studentStatus = 'EXPIRED'
        validUntil = p.validUntil ? p.validUntil.toISOString() : null
      } else {
        studentStatus = 'INACTIVE'
      }
    }
    return {
      id: svc.id,
      name: svc.name,
      description: svc.description,
      category: svc.category,
      active: svc.active,
      requiresPayment: svc.requiresPayment,
      feeCents: svc.feeCents,
      allowedRoles: svc.allowedRoles,
      trackPresence: svc.trackPresence,
      studentStatus,
      validUntil,
    }
  })

  const chart = (chartRows.rows as { day: string; entries: number; exits: number }[]).map((point) => ({
    ...point,
    entries: Number(point.entries),
    exits: Number(point.exits),
  }))

  const activeStudentServices = servicesWithStatus.filter((s) => s.studentStatus === 'ACTIVE').length

  const data: PortalData = {
    role,
    institution: account.institution,
    name: session.user.name,
    email: session.user.email,
    student: studentRecord
      ? {
          id: studentRecord.id,
          enrollmentNo: studentRecord.enrollmentNo,
          fullName: studentRecord.fullName,
          email: studentRecord.email,
          department: studentRecord.department ?? 'Undeclared',
          departmentCode: studentRecord.departmentCode ?? 'CSE',
          course: studentRecord.course,
          semester: studentRecord.semester,
          status: studentRecord.status,
          linked: true,
          linkCode: studentRecord.linkCode,
          photoUrl: studentRecord.photoData ? `/api/students/${studentRecord.id}/photo` : null,
        }
      : null,
    students: studentRows.map((student) => ({
      id: student.id,
      enrollmentNo: student.enrollmentNo,
      fullName: student.fullName,
      email: student.email,
      department: student.department ?? 'Undeclared',
      departmentCode: student.departmentCode ?? 'CSE',
      course: student.course,
      semester: student.semester,
      status: student.status,
      linked: Boolean(student.userId),
      linkCode: student.linkCode,
      photoUrl: student.photoData ? `/api/students/${student.id}/photo` : null,
    })),
    staff: (staffRows.rows as { userId: string; name: string; email: string; role: string; active: boolean; createdAt: Date | string }[]).map(
      (member) => ({
        userId: member.userId,
        name: member.name,
        email: member.email,
        role: member.role as PortalData['role'],
        active: Boolean(member.active),
        createdAt: new Date(member.createdAt).toISOString(),
      }),
    ),
    services: servicesWithStatus,
    events: eventRows.map((event) => ({
      id: event.id,
      name: event.name,
      description: event.description,
      startsAt: event.startsAt.toISOString(),
      venue: event.venue,
      capacity: event.capacity,
    })),
    activity: logs.map((item) => ({ ...item, createdAt: item.createdAt.toISOString() })),
    chart,
    metric: {
      totalStudents: Number(studentCount[0]?.value ?? 0),
      activeStudents: Number(activeStudentCount[0]?.value ?? 0),
      staffCount: Number(staffCount[0]?.value ?? 0),
      activeServices: isStudent
        ? activeStudentServices
        : Number(activeServiceCount[0]?.value ?? servicesWithStatus.filter((s) => s.active).length),
      entriesToday: Number(entryCount[0]?.value ?? 0),
      exitsToday: Number(exitCount[0]?.value ?? 0),
      upcomingEvents: Number(eventCount[0]?.value ?? eventRows.length),
      insideCampus: Number((insideRows.rows[0] as { inside: number } | undefined)?.inside ?? 0),
    },
  }

  return <Portal data={data} />
}
