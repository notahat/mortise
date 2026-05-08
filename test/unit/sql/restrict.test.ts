import { describe, expect, it } from 'vitest'

import {
    and,
    equals,
    greaterThan,
    restrict,
    toSql,
} from '../../../src/index.js'
import { users } from '../../helpers/schema.js'
import { usersChildSql } from '../../helpers/expected-sql.js'

describe('toSql for restrict', () => {
    it('wraps the source in a subselect and adds a WHERE clause', () => {
        const adults = restrict(users, (row) => greaterThan(row.age, 18))

        const result = toSql(adults)

        expect(result.sql).toBe(
            `SELECT * FROM (${usersChildSql}) AS "a2" WHERE ("a2"."age" > $1)`,
        )
        expect(result.params).toEqual([18])
    })

    it('combines predicates with and, parameterising every literal', () => {
        const filtered = restrict(users, (row) =>
            and(greaterThan(row.age, 18), equals(row.country, 'AU')),
        )

        const result = toSql(filtered)

        expect(result.sql).toBe(
            `SELECT * FROM (${usersChildSql}) AS "a2" ` +
                'WHERE (("a2"."age" > $1) AND ("a2"."country" = $2))',
        )
        expect(result.params).toEqual([18, 'AU'])
    })

    it('nests subselects when restrict is chained', () => {
        const adults = restrict(users, (row) => greaterThan(row.age, 18))
        const aussieAdults = restrict(adults, (row) =>
            equals(row.country, 'AU'),
        )

        const result = toSql(aussieAdults)

        expect(result.sql).toBe(
            'SELECT * FROM (' +
                `SELECT * FROM (${usersChildSql}) AS "a2" ` +
                'WHERE ("a2"."age" > $1)' +
                ') AS "a3" WHERE ("a3"."country" = $2)',
        )
        expect(result.params).toEqual([18, 'AU'])
    })
})
