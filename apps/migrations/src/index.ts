import { existsSync } from "node:fs"
import path from "node:path"
import process from "node:process"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { Pool } from "pg"

function resolveMigrationsFolder(): string {
  const configuredDir = process.env.MIGRATIONS_DIR?.trim()
  if (configuredDir) {
    return path.resolve(configuredDir)
  }

  const bundledDir = path.resolve(__dirname, "../migrations")
  if (existsSync(bundledDir)) {
    return bundledDir
  }

  const workspaceDir = path.resolve(__dirname, "../../../packages/database/drizzle/migrations")
  if (existsSync(workspaceDir)) {
    return workspaceDir
  }

  throw new Error(
    `Migrations folder not found. Checked "${bundledDir}" and "${workspaceDir}". Set MIGRATIONS_DIR to override.`,
  )
}

async function runMigrations(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim()
  if (!databaseUrl) {
    throw new Error("DATABASE_URL environment variable is required")
  }

  const migrationsFolder = resolveMigrationsFolder()
  const startedAt = Date.now()

  process.stdout.write(`[migrations] Starting PostgreSQL migrations from ${migrationsFolder}\n`)

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 1,
  })

  try {
    const db = drizzle(pool)
    await migrate(db, { migrationsFolder })
    const elapsedMs = Date.now() - startedAt
    process.stdout.write(`[migrations] PostgreSQL migrations completed in ${elapsedMs}ms\n`)
  }
  finally {
    await pool.end()
  }
}

runMigrations().catch((error: unknown) => {
  const message = error instanceof Error ? (error.stack ?? error.message) : String(error)
  process.stderr.write(`[migrations] Failed to run migrations: ${message}\n`)
  process.exitCode = 1
})
