// Query execution. Compiles a Relation to SQL via the pure emitter
// and runs it against a pg client or pool, returning the rows. This
// module is the imperative shell — the only place in the library
// that touches the database.

import type { Client, Pool } from 'pg'

import type { Relation, Row } from '../core/relation.js'
import { toSql, type ToSqlOptions } from '../sql/emit.js'

// Execute a Relation against the supplied pg client or pool and
// return the resulting rows. The cast to RowType[] is the trust
// point: the row type comes from how the caller constructed the
// Relation, and the emitter selects exactly those columns, so the
// cast holds when the live schema matches what was declared.
export async function execute<RowType extends Row>(
    relation: Relation<RowType>,
    client: Client | Pool,
    options?: ToSqlOptions,
): Promise<RowType[]> {
    const { sql, params } = toSql(relation, options)
    const result = await client.query(sql, [...params])
    return result.rows as RowType[]
}
