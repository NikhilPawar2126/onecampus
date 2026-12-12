import { randomUUID } from 'node:crypto'
import { hashPassword } from 'better-auth/crypto'
import { NextResponse } from 'next/server'
import { CAMPUS_ROLES, getCampusAccess, isAdminRole } from '@/lib/campus-access'
import { pool } from '@/lib/db'

const ASSIGNABLE_ROLES: readonly string[] = CAMPUS_ROLES.filter(
  (r) => r !== 'STUDENT' && r !== 'SUPER_ADMIN',
)

export async function GET() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!isAdminRole(access.role)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  const res = await pool.query(
    `SELECT cu.user_id AS "userId", u.name, u.email, cu.role, cu.active, cu.created_at AS "createdAt"
     FROM campus_users cu
     JOIN "user" u ON u.id = cu.user_id
     WHERE cu.institution_id = $1 AND cu.role <> 'STUDENT'
     ORDER BY cu.created_at DESC`,
    [access.institutionId],
  )

  return NextResponse.json({ staff: res.rows })
}

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!isAdminRole(access.role)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  let body: Record<string, unknown>
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
    }
    body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const role = typeof body.role === 'string' ? body.role.trim() : ''

  if (!ASSIGNABLE_ROLES.includes(role)) {
    return NextResponse.json({ error: 'Choose a valid staff role.' }, { status: 400 })
  }
  if (role === 'ADMIN' && access.role !== 'SUPER_ADMIN') {
    return NextResponse.json(
      { error: 'Only a Super Admin can appoint another Administrator.' },
      { status: 403 },
    )
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const existing = await client.query(
      `SELECT u.id, u.name, cu.role
       FROM "user" u
       LEFT JOIN campus_users cu ON cu.user_id = u.id
       WHERE lower(u.email) = $1
       LIMIT 1`,
      [email],
    )

    let userId: string
    let resolvedName = name

    if (existing.rowCount) {
      userId = existing.rows[0].id
      resolvedName = existing.rows[0].name
      if (existing.rows[0].role === 'SUPER_ADMIN') {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Cannot reassign a Super Admin account.' }, { status: 409 })
      }
      // Ensure this user isn't linked to a student record before promoting to staff
      const linkedStudent = await client.query(`SELECT id FROM students WHERE user_id = $1 LIMIT 1`, [userId])
      if (linkedStudent.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json(
          { error: 'That email belongs to a linked student identity. Use a dedicated staff email.' },
          { status: 409 },
        )
      }
      await client.query(
        `INSERT INTO campus_users (user_id, institution_id, role, active)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (user_id) DO UPDATE SET role = $3, active = true`,
        [userId, access.institutionId, role],
      )
    } else {
      if (name.length < 2 || name.length > 120) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Enter the staff member full name.' }, { status: 400 })
      }
      if (password.length < 8 || password.length > 128) {
        await client.query('ROLLBACK')
        return NextResponse.json(
          { error: 'Temporary password must be between 8 and 128 characters.' },
          { status: 400 },
        )
      }

      userId = randomUUID()
      const accountId = randomUUID()
      const hashed = await hashPassword(password)

      await client.query(
        `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, true, now(), now())`,
        [userId, name, email],
      )
      await client.query(
        `INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
         VALUES ($1, $2, 'credential', $3, $4, now(), now())`,
        [accountId, userId, userId, hashed],
      )
      await client.query(
        `INSERT INTO campus_users (user_id, institution_id, role, active)
         VALUES ($1, $2, $3, true)`,
        [userId, access.institutionId, role],
      )
    }

    await client.query('COMMIT')
    return NextResponse.json(
      { staff: { userId, name: resolvedName, email, role, active: true } },
      { status: 201 },
    )
  } catch {
    await client.query('ROLLBACK')
    return NextResponse.json({ error: 'Staff account could not be saved.' }, { status: 500 })
  } finally {
    client.release()
  }
}
