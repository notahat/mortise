// Operator constructors for Relation expressions. Each constructor
// builds and returns a new Relation node; the work of turning that
// tree into SQL happens in src/sql/emit.ts.
//
// Operators land here as the milestones progress. Currently: table,
// restrict.

import type { Expression } from './expression.js'
import type { Relation, Row } from './relation.js'
import { makeRowProxy, type RowProxy } from './column-proxy.js'

// Build a Relation node for a base table. The caller supplies the
// row type as a generic parameter and a list of columns matching
// that type's keys; the latter is used by the emitter to produce an
// explicit column list and to drive predicate proxies.
export function table<RowType extends Row>(
    name: string,
    columns: ReadonlyArray<keyof RowType & string>,
): Relation<RowType> {
    return { kind: 'Table', name, columns }
}

// Filter a relation to rows satisfying `predicate`. The predicate is
// a lambda that receives a column proxy whose property accesses
// produce ColumnRef values; combining those with the expression
// builders (eq, gt, and, ...) yields the predicate expression.
export function restrict<RowType extends Row>(
    source: Relation<RowType>,
    predicate: (row: RowProxy<RowType>) => Expression<boolean>,
): Relation<RowType> {
    const proxy = makeRowProxy(source, source.columns)
    return {
        kind: 'Restrict',
        source,
        predicate: predicate(proxy),
        columns: source.columns,
    }
}
