import { timingSafeEqual } from 'node:crypto'
import { headers } from 'next/headers'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { DEFAULT_INSTITUTION_SLUG } from '@/lib/db/seed-core'

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  const expectedToken = process.env.ONECAMPUS_BOOTSTRAP_TOKEN
  if (!expectedToken) {
    return NextResponse.json(
      { error: 'Administrator setup is unavailable. Configure ONECAMPUS_BOOTSTRAP_TOKEN first.' },
      { status: 503 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }
  const providedToken =
    body && typeof body === 'object' && 'token' in body && typeof body.token === 'string'
      ? body.token.trim()
      : ''
  const expected = Buffer.from(expectedToken.trim())
  const provided = Buffer.from(providedToken)
  if (!provided.length || expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return NextResponse.json({ error: 'Administrator setup could not be verified.' }, { status: 403 })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [80420261])

    const existing = await client.query("SELECT 1 FROM campus_users WHERE role = 'SUPER_ADMIN' LIMIT 1")
    if (existing.rowCount) {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'The initial administrator has already been claimed.' }, { status: 409 })
    }

    const inst = await client.query(`SELECT id FROM institutions WHERE slug = $1 LIMIT 1`, [
      DEFAULT_INSTITUTION_SLUG,
    ])
    if (!inst.rowCount) {
      await client.query('ROLLBACK')
      return NextResponse.json(
        { error: 'Default institution is not seeded yet. Run `pnpm db:setup` first.' },
        { status: 503 },
      )
    }

    await client.query(
      `INSERT INTO campus_users (user_id, institution_id, role, active)
       VALUES ($1, $2, 'SUPER_ADMIN', true)
       ON CONFLICT (user_id)
       DO UPDATE SET role = 'SUPER_ADMIN', active = true`,
      [session.user.id, inst.rows[0].id],
    )

    await client.query('COMMIT')
    return NextResponse.json({ ok: true })
  } catch {
    await client.query('ROLLBACK')
    return NextResponse.json({ error: 'Administrator setup could not be completed.' }, { status: 500 })
  } finally {
    client.release()
  }
}
