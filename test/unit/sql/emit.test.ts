import { describe, expect, it } from 'vitest'

import {
    and,
    equals,
    greaterThan,
    restrict,
    table,
    toSql,
} from '../../../src/index.js'

interface UsersRow {
    id: number
    name: string
    age: number
    country: string | null
}

const users = table<UsersRow>('users', ['id', 'name', 'age', 'country'])

describe('toSql for a base table', () => {
    it('emits SELECT with qualified column refs and a table alias', () => {
        const result = toSql(users)

        expect(result.sql).toBe(
            'SELECT "a1"."id", "a1"."name", "a1"."age", "a1"."country" ' +
                'FROM "users" AS "a1"',
        )
        expect(result.params).toEqual([])
    })

    it('escapes embedded double quotes in identifiers', () => {
        const odd = table<{ 'a"b': number }>('weird"name', ['a"b'])

        const result = toSql(odd)

        expect(result.sql).toBe('SELECT "a1"."a""b" FROM "weird""name" AS "a1"')
    })
})

describe('toSql for restrict', () => {
    it('wraps the source in a subselect and adds a WHERE clause', () => {
        const adults = restrict(users, (row) => greaterThan(row.age, 18))

        const result = toSql(adults)

        expect(result.sql).toBe(
            'SELECT * FROM (' +
                'SELECT "a1"."id", "a1"."name", "a1"."age", "a1"."country" ' +
                'FROM "users" AS "a1"' +
                ') AS "a2" WHERE ("a2"."age" > $1)',
        )
        expect(result.params).toEqual([18])
    })

    it('combines predicates with and, parameterising every literal', () => {
        const filtered = restrict(users, (row) =>
            and(greaterThan(row.age, 18), equals(row.country, 'AU')),
        )

        const result = toSql(filtered)

        expect(result.sql).toBe(
            'SELECT * FROM (' +
                'SELECT "a1"."id", "a1"."name", "a1"."age", "a1"."country" ' +
                'FROM "users" AS "a1"' +
                ') AS "a2" WHERE (("a2"."age" > $1) AND ("a2"."country" = $2))',
        )
        expect(result.params).toEqual([18, 'AU'])
    })

    it('nests subselects when restrict is chained', () => {
        const adults = restrict(users, (row) => greaterThan(row.age, 18))
        const aussieAdults = restrict(adults, (row) => equals(row.country, 'AU'))

        const result = toSql(aussieAdults)

        expect(result.sql).toBe(
            'SELECT * FROM (' +
                'SELECT * FROM (' +
                'SELECT "a1"."id", "a1"."name", "a1"."age", "a1"."country" ' +
                'FROM "users" AS "a1"' +
                ') AS "a2" WHERE ("a2"."age" > $1)' +
                ') AS "a3" WHERE ("a3"."country" = $2)',
        )
        expect(result.params).toEqual([18, 'AU'])
    })
})
