import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** Loads .env and .env.local into process.env when running standalone CLI scripts. */
export function loadLocalEnv(cwd = process.cwd()) {
  for (const filename of ['.env', '.env.local']) {
    const filePath = resolve(cwd, filename)
    if (!existsSync(filePath)) continue
    const lines = readFileSync(filePath, 'utf8').split(/\r?\n/)
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const eqIndex = line.indexOf('=')
      if (eqIndex <= 0) continue
      const key = line.slice(0, eqIndex).trim()
      let value = line.slice(eqIndex + 1).trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
      if (!(key in process.env)) {
        process.env[key] = value
      }
    }
  }
}
