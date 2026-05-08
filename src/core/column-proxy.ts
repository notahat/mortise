// The column proxy supplied to predicate lambdas. Given a Relation
// whose published columns are known, the proxy exposes each column
// as a ColumnRef so that `row.age` in `restrict(users, row =>
// gt(row.age, 18))` evaluates to a value that the expression
// builders can wrap.
//
// We build the proxy eagerly from the column list rather than via a
// runtime Proxy: it keeps debugging predictable (Object.keys returns
// real columns, console.log shows real values) and the column list
// is always known to the operator that needs the proxy.

import type { ColumnRef } from './expression.js'
import type { Relation, Row } from './relation.js'

export type RowProxy<RowType extends Row> = {
    readonly [K in keyof RowType & string]: ColumnRef<RowType[K]>
}

// Build the proxy a predicate lambda is invoked with. Each property
// is a ColumnRef pointing back at `source`, so the SQL emitter can
// later resolve which alias to qualify the column with.
export function makeRowProxy<RowType extends Row>(
    source: Relation<RowType>,
    columns: ReadonlyArray<keyof RowType & string>,
): RowProxy<RowType> {
    const proxy: Record<string, ColumnRef> = {}
    for (const column of columns) {
        proxy[column] = { kind: 'ColumnRef', source, column }
    }
    return proxy as RowProxy<RowType>
}
