import { resolve } from 'node:path'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'
import { loadLocalEnv } from './env'

async function main() {
  loadLocalEnv()
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set. Add it to .env.local before running migrations.')
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 })
  try {
    const db = drizzle(pool)
    await migrate(db, { migrationsFolder: resolve(process.cwd(), 'drizzle') })
    console.log('Migrations applied successfully.')
  } finally {
    await pool.end()
  }
}

main().catch((error) => {
  console.error('Migration failed:', error)
  process.exit(1)
})
