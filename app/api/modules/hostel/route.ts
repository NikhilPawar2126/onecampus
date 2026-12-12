import { and, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, getLinkedStudent, isAdminRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { hostelAllocations, hostelRooms, students } from '@/lib/db/schema'

function canManageHostel(role: string) {
  return isAdminRole(role) || role === 'HOSTEL_WARDEN'
}

export async function GET() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  const rooms = await db
    .select()
    .from(hostelRooms)
    .where(eq(hostelRooms.institutionId, access.institutionId))
    .orderBy(hostelRooms.blockName, hostelRooms.roomNumber)

  if (canManageHostel(access.role)) {
    const allocations = await db
      .select({
        id: hostelAllocations.id,
        roomId: hostelAllocations.roomId,
        blockName: hostelRooms.blockName,
        roomNumber: hostelRooms.roomNumber,
        studentId: hostelAllocations.studentId,
        studentName: students.fullName,
        enrollmentNo: students.enrollmentNo,
        bedNumber: hostelAllocations.bedNumber,
        status: hostelAllocations.status,
        allocatedAt: hostelAllocations.allocatedAt,
      })
      .from(hostelAllocations)
      .innerJoin(hostelRooms, eq(hostelAllocations.roomId, hostelRooms.id))
      .innerJoin(students, eq(hostelAllocations.studentId, students.id))
      .where(eq(hostelAllocations.institutionId, access.institutionId))
      .orderBy(desc(hostelAllocations.allocatedAt))
      .limit(100)

    return NextResponse.json({ rooms, allocations })
  }

  if (access.role === 'STUDENT') {
    const student = await getLinkedStudent(access.userId, access.institutionId)
    if (!student) return NextResponse.json({ rooms: [], allocations: [] })

    const myAllocations = await db
      .select({
        id: hostelAllocations.id,
        roomId: hostelAllocations.roomId,
        blockName: hostelRooms.blockName,
        roomNumber: hostelRooms.roomNumber,
        bedNumber: hostelAllocations.bedNumber,
        status: hostelAllocations.status,
        allocatedAt: hostelAllocations.allocatedAt,
      })
      .from(hostelAllocations)
      .innerJoin(hostelRooms, eq(hostelAllocations.roomId, hostelRooms.id))
      .where(
        and(
          eq(hostelAllocations.institutionId, access.institutionId),
          eq(hostelAllocations.studentId, student.id),
        ),
      )
      .orderBy(desc(hostelAllocations.allocatedAt))

    return NextResponse.json({ rooms: [], allocations: myAllocations })
  }

  return NextResponse.json({ error: 'Hostel records are restricted.' }, { status: 403 })
}

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!canManageHostel(access.role)) {
    return NextResponse.json({ error: 'Hostel warden or administrator access required.' }, { status: 403 })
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

  if (action === 'CREATE_ROOM') {
    const blockName = typeof body.blockName === 'string' ? body.blockName.trim() : ''
    const roomNumber = typeof body.roomNumber === 'string' ? body.roomNumber.trim() : ''
    const capacity = Number(body.capacity ?? 2)
    const monthlyFeeRupees = Number(body.monthlyFeeRupees ?? 4500)

    if (!blockName || !roomNumber || !Number.isInteger(capacity) || capacity < 1 || capacity > 8) {
      return NextResponse.json({ error: 'Check block, room number, and capacity (1–8).' }, { status: 400 })
    }

    try {
      const [room] = await db
        .insert(hostelRooms)
        .values({
          institutionId: access.institutionId,
          blockName,
          roomNumber,
          capacity,
          monthlyFeeCents: Math.max(0, Math.round(monthlyFeeRupees * 100)),
        })
        .returning()
      return NextResponse.json({ room }, { status: 201 })
    } catch {
      return NextResponse.json({ error: 'Room already exists in that block.' }, { status: 409 })
    }
  }

  if (action === 'ALLOCATE') {
    const roomId = typeof body.roomId === 'string' ? body.roomId : ''
    const enrollmentNo = typeof body.enrollmentNo === 'string' ? body.enrollmentNo.trim().toUpperCase() : ''
    const bedNumber = typeof body.bedNumber === 'string' && body.bedNumber.trim() ? body.bedNumber.trim() : 'Bed A'

    if (!/^[0-9a-f-]{36}$/i.test(roomId) || !enrollmentNo) {
      return NextResponse.json({ error: 'Select a room and enter student enrollment ID.' }, { status: 400 })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const studentRes = await client.query(
        `SELECT id, status FROM students WHERE institution_id = $1 AND upper(enrollment_no) = $2 LIMIT 1`,
        [access.institutionId, enrollmentNo],
      )
      if (!studentRes.rowCount || studentRes.rows[0].status !== 'ACTIVE') {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Active student with that enrollment ID was not found.' }, { status: 404 })
      }
      const studentId = studentRes.rows[0].id as string

      // Verify student has active Hostel permission
      const permRes = await client.query(
        `SELECT 1 FROM student_permissions p
         JOIN services sv ON sv.id = p.service_id
         WHERE p.student_id = $1 AND sv.institution_id = $2 AND sv.name = 'Hostel'
           AND p.status = 'ACTIVE' AND (p.valid_until IS NULL OR p.valid_until > now())`,
        [studentId, access.institutionId],
      )
      if (!permRes.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json(
          { error: 'Student does not have an active Hostel permission. Complete hostel fee payment or grant permission first.' },
          { status: 403 },
        )
      }

      const existingAlloc = await client.query(
        `SELECT id FROM hostel_allocations WHERE student_id = $1 AND status = 'ACTIVE' LIMIT 1`,
        [studentId],
      )
      if (existingAlloc.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Student already has an active hostel room allocation.' }, { status: 409 })
      }

      const roomRes = await client.query(
        `SELECT id, capacity, occupied_count FROM hostel_rooms WHERE id = $1 AND institution_id = $2 FOR UPDATE`,
        [roomId, access.institutionId],
      )
      if (!roomRes.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Hostel room not found.' }, { status: 404 })
      }
      const room = roomRes.rows[0]
      if (room.occupied_count >= room.capacity) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'This room is already at full capacity.' }, { status: 409 })
      }

      const inserted = await client.query(
        `INSERT INTO hostel_allocations (institution_id, room_id, student_id, bed_number, status, allocated_by_user_id)
         VALUES ($1,$2,$3,$4,'ACTIVE',$5) RETURNING id`,
        [access.institutionId, roomId, studentId, bedNumber, access.userId],
      )
      await client.query(`UPDATE hostel_rooms SET occupied_count = occupied_count + 1 WHERE id = $1`, [roomId])
      await client.query('COMMIT')
      return NextResponse.json({ allocationId: inserted.rows[0].id }, { status: 201 })
    } catch {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'Allocation could not be completed.' }, { status: 500 })
    } finally {
      client.release()
    }
  }

  if (action === 'VACATE') {
    const allocationId = typeof body.allocationId === 'string' ? body.allocationId : ''
    if (!/^[0-9a-f-]{36}$/i.test(allocationId)) {
      return NextResponse.json({ error: 'Invalid allocation ID.' }, { status: 400 })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const updated = await client.query(
        `UPDATE hostel_allocations
         SET status = 'VACATED', vacated_at = now()
         WHERE id = $1 AND institution_id = $2 AND status = 'ACTIVE'
         RETURNING room_id`,
        [allocationId, access.institutionId],
      )
      if (!updated.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Active allocation not found.' }, { status: 404 })
      }
      await client.query(
        `UPDATE hostel_rooms SET occupied_count = GREATEST(occupied_count - 1, 0) WHERE id = $1`,
        [updated.rows[0].room_id],
      )
      await client.query('COMMIT')
      return NextResponse.json({ ok: true })
    } catch {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'Could not vacate room.' }, { status: 500 })
    } finally {
      client.release()
    }
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 })
}
