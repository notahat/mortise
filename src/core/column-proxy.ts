// The column proxy supplied to predicate lambdas. Given a Relation
// whose published columns are `cols`, the proxy exposes each column
// as a ColumnRef so that `u.age` in `restrict(users, u => gt(u.age,
// 18))` evaluates to a value that the expression builders can wrap.
//
// We build the proxy eagerly from the column list rather than via a
// runtime Proxy: it keeps debugging predictable (Object.keys returns
// real columns, console.log shows real values) and the column list
// is always known to the operator that needs the proxy.

import type { ColumnRef } from './expression.js'
import type { Relation, Row } from './relation.js'

export type RowProxy<TRow extends Row> = {
    readonly [K in keyof TRow & string]: ColumnRef<TRow[K]>
}

// Build the proxy a predicate lambda is invoked with. Each property
// is a ColumnRef pointing back at `source`, so the SQL emitter can
// later resolve which alias to qualify the column with.
export function makeRowProxy<TRow extends Row>(
    source: Relation<TRow>,
    columns: ReadonlyArray<keyof TRow & string>,
): RowProxy<TRow> {
    const proxy: Record<string, ColumnRef> = {}
    for (const column of columns) {
        proxy[column] = { kind: 'ColumnRef', source, column }
    }
    return proxy as RowProxy<TRow>
}
