// SQL emission. Walks a Relation tree and produces a SQL string plus
// the parameter array to pass to the driver. The emitter is pure —
// no I/O, no driver dependency — so it can be exercised entirely in
// unit tests and surfaced to users for inspection.
//
// For M1 only the Table variant is handled. As new Relation variants
// land in later milestones, each adds its own case to the switch in
// toSql; TypeScript's exhaustiveness check will flag any omissions.

import type { Relation, Row, TableRel } from '../core/relation.js'

export interface EmitResult {
  readonly sql: string
  readonly params: ReadonlyArray<unknown>
}

// Compile a Relation expression to SQL. The result is the literal
// SQL text plus the ordered parameter array — both safe to pass to
// `pg`'s `client.query(sql, params)`.
export function toSql<TRow extends Row>(relation: Relation<TRow>): EmitResult {
  switch (relation.kind) {
    case 'Table':
      return emitTable(relation)
  }
}

// Emit a base table reference as `SELECT col1, col2, ... FROM tbl`.
// We list columns explicitly rather than using `*` so the rows
// returned by Postgres line up with the declared row type even when
// the live table has additional columns.
function emitTable<TRow extends Row>(relation: TableRel<TRow>): EmitResult {
  const cols = relation.columns.map(quoteIdentifier).join(', ')
  return {
    sql: `SELECT ${cols} FROM ${quoteIdentifier(relation.name)}`,
    params: [],
  }
}

// Quote a SQL identifier (table or column name) by wrapping in
// double quotes and escaping any embedded double quotes. This is the
// standard SQL-conformant way to quote identifiers and lets us pass
// arbitrary names safely.
function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`
}
