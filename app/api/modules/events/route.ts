import { and, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, getLinkedStudent, isAdminRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { campusEvents, eventRegistrations, students } from '@/lib/db/schema'

function canManageEvents(role: string) {
  return isAdminRole(role) || role === 'EVENT_COORDINATOR'
}

export async function GET() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  const eventsRes = await pool.query(
    `SELECT e.id, e.name, e.description, e.starts_at AS "startsAt", e.venue, e.capacity, e.active,
            COUNT(r.id) FILTER (WHERE r.status <> 'CANCELLED')::int AS "registeredCount"
     FROM campus_events e
     LEFT JOIN event_registrations r ON r.event_id = e.id
     WHERE e.institution_id = $1 AND e.active = true
     GROUP BY e.id
     ORDER BY e.starts_at ASC`,
    [access.institutionId],
  )

  if (canManageEvents(access.role)) {
    const registrations = await db
      .select({
        id: eventRegistrations.id,
        eventId: eventRegistrations.eventId,
        eventName: campusEvents.name,
        studentName: students.fullName,
        enrollmentNo: students.enrollmentNo,
        status: eventRegistrations.status,
        registeredAt: eventRegistrations.registeredAt,
        checkedInAt: eventRegistrations.checkedInAt,
      })
      .from(eventRegistrations)
      .innerJoin(campusEvents, eq(eventRegistrations.eventId, campusEvents.id))
      .innerJoin(students, eq(eventRegistrations.studentId, students.id))
      .where(eq(eventRegistrations.institutionId, access.institutionId))
      .orderBy(desc(eventRegistrations.registeredAt))
      .limit(100)

    return NextResponse.json({ events: eventsRes.rows, registrations })
  }

  if (access.role === 'STUDENT') {
    const student = await getLinkedStudent(access.userId, access.institutionId)
    if (!student) return NextResponse.json({ events: eventsRes.rows, registrations: [] })

    const myRegs = await db
      .select({
        id: eventRegistrations.id,
        eventId: eventRegistrations.eventId,
        status: eventRegistrations.status,
        registeredAt: eventRegistrations.registeredAt,
        checkedInAt: eventRegistrations.checkedInAt,
      })
      .from(eventRegistrations)
      .where(
        and(
          eq(eventRegistrations.institutionId, access.institutionId),
          eq(eventRegistrations.studentId, student.id),
        ),
      )

    return NextResponse.json({ events: eventsRes.rows, registrations: myRegs })
  }

  return NextResponse.json({ events: eventsRes.rows, registrations: [] })
}

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  let body: Record<string, unknown>
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object') return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
    body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  const action = typeof body.action === 'string' ? body.action : ''

  if (action === 'CREATE_EVENT') {
    if (!canManageEvents(access.role)) {
      return NextResponse.json({ error: 'Event coordinator or administrator access required.' }, { status: 403 })
    }
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const description = typeof body.description === 'string' ? body.description.trim() : ''
    const venue = typeof body.venue === 'string' ? body.venue.trim() : ''
    const startsAt = typeof body.startsAt === 'string' ? new Date(body.startsAt) : null
    const capacity = Number(body.capacity ?? 200)

    if (name.length < 2 || venue.length < 2 || !startsAt || Number.isNaN(startsAt.getTime()) || capacity < 1) {
      return NextResponse.json({ error: 'Enter event name, venue, date/time, and capacity.' }, { status: 400 })
    }

    const [created] = await db
      .insert(campusEvents)
      .values({
        institutionId: access.institutionId,
        name,
        description,
        venue,
        startsAt,
        capacity: Math.round(capacity),
        active: true,
        createdByUserId: access.userId,
      })
      .returning()
    return NextResponse.json({ event: created }, { status: 201 })
  }

  if (action === 'REGISTER') {
    if (access.role !== 'STUDENT') {
      return NextResponse.json({ error: 'Student account required to register.' }, { status: 403 })
    }
    const student = await getLinkedStudent(access.userId, access.institutionId)
    if (!student || student.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Active linked student identity required.' }, { status: 403 })
    }
    const eventId = typeof body.eventId === 'string' ? body.eventId : ''
    if (!/^[0-9a-f-]{36}$/i.test(eventId)) {
      return NextResponse.json({ error: 'Invalid event ID.' }, { status: 400 })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const eventRes = await client.query(
        `SELECT id, capacity FROM campus_events WHERE id = $1 AND institution_id = $2 AND active = true FOR UPDATE`,
        [eventId, access.institutionId],
      )
      if (!eventRes.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Event not found.' }, { status: 404 })
      }
      const countRes = await client.query(
        `SELECT count(*)::int AS cnt FROM event_registrations WHERE event_id = $1 AND status <> 'CANCELLED'`,
        [eventId],
      )
      if (countRes.rows[0].cnt >= eventRes.rows[0].capacity) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'This event has reached capacity.' }, { status: 409 })
      }

      await client.query(
        `INSERT INTO event_registrations (institution_id, event_id, student_id, status)
         VALUES ($1,$2,$3,'REGISTERED')
         ON CONFLICT (event_id, student_id)
         DO UPDATE SET status = 'REGISTERED'`,
        [access.institutionId, eventId, student.id],
      )
      await client.query('COMMIT')
      return NextResponse.json({ ok: true, status: 'REGISTERED' }, { status: 201 })
    } catch {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'Event registration failed.' }, { status: 500 })
    } finally {
      client.release()
    }
  }

  if (action === 'CHECK_IN') {
    if (!canManageEvents(access.role)) {
      return NextResponse.json({ error: 'Event coordinator or administrator access required.' }, { status: 403 })
    }
    const eventId = typeof body.eventId === 'string' ? body.eventId : ''
    const enrollmentNo = typeof body.enrollmentNo === 'string' ? body.enrollmentNo.trim().toUpperCase() : ''

    if (!/^[0-9a-f-]{36}$/i.test(eventId) || !enrollmentNo) {
      return NextResponse.json({ error: 'Select event and enter enrollment ID.' }, { status: 400 })
    }

    const studentRes = await pool.query(
      `SELECT id, full_name FROM students WHERE institution_id = $1 AND upper(enrollment_no) = $2 AND status = 'ACTIVE' LIMIT 1`,
      [access.institutionId, enrollmentNo],
    )
    if (!studentRes.rowCount) {
      return NextResponse.json({ error: 'Active student not found.' }, { status: 404 })
    }
    const student = studentRes.rows[0]

    const updated = await pool.query(
      `UPDATE event_registrations
       SET status = 'CHECKED_IN', checked_in_at = now(), checked_in_by_user_id = $3
       WHERE event_id = $1 AND student_id = $2 AND status IN ('REGISTERED', 'CHECKED_IN')
       RETURNING id, checked_in_at AS "checkedInAt"`,
      [eventId, student.id, access.userId],
    )
    if (!updated.rowCount) {
      return NextResponse.json(
        { error: 'Student is not registered for this event.' },
        { status: 404 },
      )
    }

    return NextResponse.json({ ok: true, studentName: student.full_name })
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 })
}
