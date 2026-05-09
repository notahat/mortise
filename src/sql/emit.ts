// SQL emission entry point. Compiles a Relation tree to a SQL
// string plus the parameter array. The emitter is pure — no I/O, no
// driver dependency — so it can be exercised entirely in unit tests
// and surfaced to users for inspection via `toSql`.
//
// Strategy and layout: every operator wraps its child in a subselect
// with a fresh alias `aN`. Per-operator emitters live in
// `./emit-relation.ts`; expression emission (predicates, column
// references, literals) lives in `./emit-expression.ts`. This file
// holds the public surface (toSql, the option / result types) and
// the EmitContext that's threaded through both layers.
//
// Set vs bag semantics. Classical relational algebra is set-based;
// SQL is bag-based. We default to `set` so the library's behaviour
// matches the algebra it implements: Project emits SELECT DISTINCT,
// Union emits UNION (not UNION ALL), Difference emits EXCEPT (not
// EXCEPT ALL). Callers can opt into `bag` semantics on toSql /
// execute to get SQL's natural behaviour back — useful when the
// performance cost of deduplication matters, or when reading the
// emitted SQL needs to feel idiomatic.

import type { Relation, Row } from "../core/relation.js"
import { emitRelation } from "./emit-relation.js"

export type Semantics = "set" | "bag"

export interface ToSqlOptions {
  readonly semantics?: Semantics
}

export interface EmitResult {
  readonly sql: string
  readonly params: ReadonlyArray<unknown>
}

// Threaded through the walk by both the relation and expression
// emitters. The alias counter and the parameter array are mutable
// so that nested calls accumulate into a shared state — keeping the
// per-node return type small.
export interface EmitContext {
  nextAliasNumber: number
  readonly params: unknown[]
  readonly semantics: Semantics
}

// Compile a Relation expression to SQL. The result is the literal
// SQL text plus the ordered parameter array — both safe to pass to
// `pg`'s `client.query(sql, params)`.
export function toSql<RowType extends Row>(
  relation: Relation<RowType>,
  options: ToSqlOptions = {},
): EmitResult {
  const context: EmitContext = {
    nextAliasNumber: 1,
    params: [],
    semantics: options.semantics ?? "set",
  }
  const emitted = emitRelation(relation, context)
  return { sql: emitted.sql, params: context.params }
}
