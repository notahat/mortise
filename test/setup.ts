// Vitest globalSetup. Runs once before any test in the suite. Drops
// and recreates the dedicated test database so each run starts from
// a known empty state, then applies the schema fixture so integration
// tests have their tables and seed rows in place.
//
// We connect using whatever the standard pg environment variables
// (PGUSER, PGHOST, PGPORT, PGPASSWORD) are set to, falling back to
// the libpq defaults. The admin connection targets the `postgres`
// database, since you cannot drop the database you are connected to.

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { Client } from "pg"

const TEST_DB_NAME = "mortise_test"

const here = dirname(fileURLToPath(import.meta.url))
const schemaPath = join(here, "fixtures", "schema.sql")

export async function setup(): Promise<void> {
  await resetTestDatabase()
  await applySchema()
}

// Drop and recreate the test database. Idempotent: safe to run from
// a clean machine, a partially-set-up state, or a previously-run
// state.
async function resetTestDatabase(): Promise<void> {
  const admin = new Client({ database: "postgres" })
  await admin.connect()
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}"`)
    await admin.query(`CREATE DATABASE "${TEST_DB_NAME}"`)
  } finally {
    await admin.end()
  }
}

// Connect to the freshly-created test database and apply the schema
// fixture (DDL + seed inserts) as a single multi-statement query.
async function applySchema(): Promise<void> {
  const test = new Client({ database: TEST_DB_NAME })
  await test.connect()
  try {
    const schema = readFileSync(schemaPath, "utf8")
    await test.query(schema)
  } finally {
    await test.end()
  }
}
