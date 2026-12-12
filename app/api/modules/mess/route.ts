import { and, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, getLinkedStudent, isAdminRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { messClaims, messMeals, students } from '@/lib/db/schema'

function canManageMess(role: string) {
  return isAdminRole(role) || role === 'MESS_MANAGER'
}

export async function GET() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  const meals = await db
    .select()
    .from(messMeals)
    .where(eq(messMeals.institutionId, access.institutionId))
    .orderBy(desc(messMeals.mealDate), messMeals.mealType)
    .limit(40)

  if (canManageMess(access.role)) {
    const claims = await db
      .select({
        id: messClaims.id,
        mealId: messClaims.mealId,
        mealDate: messMeals.mealDate,
        mealType: messMeals.mealType,
        studentName: students.fullName,
        enrollmentNo: students.enrollmentNo,
        claimedAt: messClaims.claimedAt,
      })
      .from(messClaims)
      .innerJoin(messMeals, eq(messClaims.mealId, messMeals.id))
      .innerJoin(students, eq(messClaims.studentId, students.id))
      .where(eq(messClaims.institutionId, access.institutionId))
      .orderBy(desc(messClaims.claimedAt))
      .limit(100)

    return NextResponse.json({ meals, claims })
  }

  if (access.role === 'STUDENT') {
    const student = await getLinkedStudent(access.userId, access.institutionId)
    if (!student) return NextResponse.json({ meals, claims: [] })

    const myClaims = await db
      .select({
        id: messClaims.id,
        mealId: messClaims.mealId,
        mealDate: messMeals.mealDate,
        mealType: messMeals.mealType,
        claimedAt: messClaims.claimedAt,
      })
      .from(messClaims)
      .innerJoin(messMeals, eq(messClaims.mealId, messMeals.id))
      .where(and(eq(messClaims.institutionId, access.institutionId), eq(messClaims.studentId, student.id)))
      .orderBy(desc(messClaims.claimedAt))
      .limit(50)

    return NextResponse.json({ meals, claims: myClaims })
  }

  return NextResponse.json({ meals, claims: [] })
}

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!canManageMess(access.role)) {
    return NextResponse.json({ error: 'Mess manager or administrator access required.' }, { status: 403 })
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

  if (action === 'UPSERT_MEAL') {
    const mealDate =
      typeof body.mealDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.mealDate)
        ? body.mealDate
        : new Date().toISOString().slice(0, 10)
    const mealType = typeof body.mealType === 'string' ? body.mealType.toUpperCase() : ''
    const menu = typeof body.menu === 'string' ? body.menu.trim() : ''

    if (!['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER'].includes(mealType) || menu.length < 3) {
      return NextResponse.json({ error: 'Select meal type and enter menu items.' }, { status: 400 })
    }

    const res = await pool.query(
      `INSERT INTO mess_meals (institution_id, meal_date, meal_type, menu, active)
       VALUES ($1,$2,$3,$4,true)
       ON CONFLICT (institution_id, meal_date, meal_type)
       DO UPDATE SET menu = $4, active = true
       RETURNING id, meal_date AS "mealDate", meal_type AS "mealType", menu`,
      [access.institutionId, mealDate, mealType, menu],
    )
    return NextResponse.json({ meal: res.rows[0] }, { status: 201 })
  }

  if (action === 'CLAIM_MEAL') {
    const mealId = typeof body.mealId === 'string' ? body.mealId : ''
    const enrollmentNo = typeof body.enrollmentNo === 'string' ? body.enrollmentNo.trim().toUpperCase() : ''

    if (!/^[0-9a-f-]{36}$/i.test(mealId) || !enrollmentNo) {
      return NextResponse.json({ error: 'Select a meal and student enrollment ID.' }, { status: 400 })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const studentRes = await client.query(
        `SELECT id, status, full_name FROM students WHERE institution_id = $1 AND upper(enrollment_no) = $2 LIMIT 1`,
        [access.institutionId, enrollmentNo],
      )
      if (!studentRes.rowCount || studentRes.rows[0].status !== 'ACTIVE') {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Active student not found.' }, { status: 404 })
      }
      const studentId = studentRes.rows[0].id as string

      const permRes = await client.query(
        `SELECT 1 FROM student_permissions p
         JOIN services sv ON sv.id = p.service_id
         WHERE p.student_id = $1 AND sv.institution_id = $2 AND sv.name = 'Mess'
           AND p.status = 'ACTIVE' AND (p.valid_until IS NULL OR p.valid_until > now())`,
        [studentId, access.institutionId],
      )
      if (!permRes.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json(
          { error: 'Student does not have active Mess permission. Complete Mess fee payment first.' },
          { status: 403 },
        )
      }

      const mealRes = await client.query(
        `SELECT id FROM mess_meals WHERE id = $1 AND institution_id = $2 AND active = true LIMIT 1`,
        [mealId, access.institutionId],
      )
      if (!mealRes.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Meal session not found.' }, { status: 404 })
      }

      const inserted = await client.query(
        `INSERT INTO mess_claims (institution_id, meal_id, student_id, claimed_by_staff_id)
         VALUES ($1,$2,$3,$4) RETURNING id, claimed_at AS "claimedAt"`,
        [access.institutionId, mealId, studentId, access.userId],
      )
      await client.query('COMMIT')
      return NextResponse.json(
        { claimId: inserted.rows[0].id, studentName: studentRes.rows[0].full_name },
        { status: 201 },
      )
    } catch (error) {
      await client.query('ROLLBACK')
      if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
        return NextResponse.json({ error: 'Duplicate meal claim blocked: student already claimed this meal.' }, { status: 409 })
      }
      return NextResponse.json({ error: 'Could not record meal claim.' }, { status: 500 })
    } finally {
      client.release()
    }
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 })
}
