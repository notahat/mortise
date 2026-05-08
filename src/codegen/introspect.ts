// Read column metadata for all tables in a Postgres schema from
// `information_schema.columns`, and shape the rows into a list of
// `TableMetadata` objects ready for `emitTables`.

import type { Client, Pool } from "pg"

import type { ColumnMetadata, TableMetadata } from "./emit-types.js"

interface InformationSchemaRow {
  table_name: string
  column_name: string
  data_type: string
  is_nullable: "YES" | "NO"
  ordinal_position: number
}

const INTROSPECT_QUERY = `
  SELECT table_name, column_name, data_type, is_nullable, ordinal_position
  FROM information_schema.columns
  WHERE table_schema = $1
  ORDER BY table_name, ordinal_position
`

// Returns one TableMetadata per table in the schema, in alphabetical
// order. Columns within each table are in their declared order
// (`ordinal_position`), matching how Postgres stores them.
export async function introspect(
  client: Client | Pool,
  schema: string,
): Promise<ReadonlyArray<TableMetadata>> {
  const result = await client.query<InformationSchemaRow>(INTROSPECT_QUERY, [
    schema,
  ])

  const columnsByTable = new Map<string, ColumnMetadata[]>()
  for (const row of result.rows) {
    const columns = columnsByTable.get(row.table_name) ?? []
    columns.push({
      name: row.column_name,
      type: row.data_type,
      nullable: row.is_nullable === "YES",
    })
    columnsByTable.set(row.table_name, columns)
  }

  return Array.from(columnsByTable.entries()).map(([name, columns]) => ({
    name,
    columns,
  }))
}
