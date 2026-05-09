// Entry point for the mortise sandbox console. See
// docs/plans/06-sandbox-console.md for the design.
//
// On every start, drops and recreates the dedicated sandbox database
// and applies the fixture (DDL + rich seed) so each session begins
// from a known state. The REPL itself is wired up in a later commit.
//
// Connection uses the standard libpq environment variables (PGUSER,
// PGHOST, PGPORT, PGPASSWORD), same as the test suite. The admin
// connection targets the `postgres` database, since you cannot drop
// the database you are connected to.

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { Client } from "pg"

const SANDBOX_DATABASE_NAME = "mortise_sandbox"

const here = dirname(fileURLToPath(import.meta.url))
const fixturePath = join(here, "fixture.sql")

await resetSandboxDatabase()
await applyFixture()

console.log("sandbox starting")

// Drop and recreate the sandbox database. Idempotent: safe to run
// from a clean machine, a partially-set-up state, or a previously-run
// state.
async function resetSandboxDatabase(): Promise<void> {
  const admin = new Client({ database: "postgres" })
  await admin.connect()
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${SANDBOX_DATABASE_NAME}"`)
    await admin.query(`CREATE DATABASE "${SANDBOX_DATABASE_NAME}"`)
  } finally {
    await admin.end()
  }
}

// Connect to the freshly-created sandbox database and apply the
// fixture (DDL + seed inserts) as a single multi-statement query.
async function applyFixture(): Promise<void> {
  const sandbox = new Client({ database: SANDBOX_DATABASE_NAME })
  await sandbox.connect()
  try {
    const fixture = readFileSync(fixturePath, "utf8")
    await sandbox.query(fixture)
  } finally {
    await sandbox.end()
  }
}
