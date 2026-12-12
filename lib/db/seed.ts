import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { loadLocalEnv } from './env'
import * as schema from './schema'
import { seedDatabase } from './seed-core'

async function main() {
  loadLocalEnv()
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set. Add it to .env.local before running the seed script.')
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 })
  try {
    const db = drizzle(pool, { schema })
    const institution = await seedDatabase(db)
    console.log(`Seeded institution "${institution.name}" (${institution.slug}) and default campus modules.`)
  } finally {
    await pool.end()
  }
}

main().catch((error) => {
  console.error('Seed failed:', error)
  process.exit(1)
})
