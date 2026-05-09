#!/usr/bin/env node
// CLI entry point for `mortise-introspect`. Reads a Postgres schema
// via `information_schema.columns` and writes a TS file with one
// `Row` interface and one `table(...)` constant per table.
//
// Usage:
//
//     mortise-introspect --out src/db/tables.ts [--url <connstr>] [--schema <name>]
//
// `--url` is optional; when omitted, the standard pg environment
// variables (PGHOST, PGUSER, PGPASSWORD, PGDATABASE, PGPORT) drive
// the connection. `--schema` defaults to `public`.

import { writeFileSync } from "node:fs"
import { parseArgs } from "node:util"

import { Client } from "pg"

import { emitTables } from "./emit-types.js"
import { introspect } from "./introspect.js"

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      url: { type: "string" },
      schema: { type: "string", default: "public" },
      out: { type: "string" },
    },
  })

  if (values.out === undefined) {
    console.error("missing required option: --out <path>")
    process.exit(1)
  }

  const client = values.url
    ? new Client({ connectionString: values.url })
    : new Client()
  await client.connect()

  try {
    const tables = await introspect(client, values.schema!)
    const code = emitTables(tables)
    writeFileSync(values.out, code, "utf8")
    console.log(`wrote ${tables.length} table(s) to ${values.out}`)
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
