// Entry point for the mortise sandbox console. See
// docs/plans/06-sandbox-console.md for the design.
//
// On every start, drops and recreates the dedicated sandbox database
// and applies the fixture (DDL + rich seed) so each session begins
// from a known state. Then opens a long-lived pg Client, populates a
// Node REPL with the mortise primitives, the four pre-built table
// relations, the raw client, and a `run(relation)` wrapper that hides
// the client-passing ceremony.
//
// Connection uses the standard libpq environment variables (PGUSER,
// PGHOST, PGPORT, PGPASSWORD), same as the test suite. The admin
// connection targets the `postgres` database, since you cannot drop
// the database you are connected to.

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import * as repl from "node:repl"
import { fileURLToPath } from "node:url"

import { Client } from "pg"

import * as mortise from "../src/index.js"
import type { Relation, Row } from "../src/index.js"
import {
  enrollments,
  requiredCourses,
  roles,
  users,
} from "./schema.js"

const SANDBOX_DATABASE_NAME = "mortise_sandbox"

const here = dirname(fileURLToPath(import.meta.url))
const fixturePath = join(here, "fixture.sql")

await resetSandboxDatabase()
await applyFixture()

const client = new Client({ database: SANDBOX_DATABASE_NAME })
await client.connect()

// Wrapper that hides the client-passing ceremony. `run(relation)` is
// the one-line equivalent of `execute(relation, client)`.
function run<RowType extends Row>(
  relation: Relation<RowType>,
): Promise<RowType[]> {
  return mortise.execute(relation, client)
}

console.log(`mortise sandbox connected to ${SANDBOX_DATABASE_NAME}`)
console.log("tables: users, roles, enrollments, requiredCourses")
console.log("try: await run(users)")

const replServer = repl.start({ prompt: "mortise> " })

Object.assign(replServer.context, mortise, {
  client,
  enrollments,
  requiredCourses,
  roles,
  run,
  users,
})

replServer.on("exit", () => {
  void client.end()
})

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
