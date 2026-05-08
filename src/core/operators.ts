// Operator constructors for Relation expressions. Each constructor
// builds and returns a new Relation node; the work of turning that
// tree into SQL happens in src/sql/emit.ts.
//
// For M1 the only constructor is `table`, which introduces a base
// table relation. The other RA operators (restrict, project, rename,
// union, difference, product, join) will be added in subsequent
// milestones.

import type { Relation, Row } from './relation.js'

// Build a Relation node for a base table. The caller supplies the
// row type as a generic parameter and a list of columns matching
// that type's keys; the latter is used by the emitter to produce an
// explicit column list and (later) to drive predicate proxies.
export function table<TRow extends Row>(
  name: string,
  columns: ReadonlyArray<keyof TRow & string>,
): Relation<TRow> {
  return { kind: 'Table', name, columns }
}
