import { describe, expect, it } from 'vitest'

import {
    and,
    equals,
    greaterThan,
    project,
    rename,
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

const usersChildSql =
    'SELECT "a1"."id", "a1"."name", "a1"."age", "a1"."country" ' +
    'FROM "users" AS "a1"'

describe('toSql for a base table', () => {
    it('emits SELECT with qualified column refs and a table alias', () => {
        const result = toSql(users)

        expect(result.sql).toBe(usersChildSql)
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

describe('toSql for project', () => {
    it('emits SELECT of the projected columns under bag semantics by default', () => {
        const idsAndNames = project(users, 'id', 'name')

        const result = toSql(idsAndNames)

        expect(result.sql).toBe(
            `SELECT "a2"."id", "a2"."name" FROM (${usersChildSql}) AS "a2"`,
        )
        expect(result.params).toEqual([])
    })

    it('emits SELECT DISTINCT under set semantics', () => {
        const idsAndNames = project(users, 'id', 'name')

        const result = toSql(idsAndNames, { semantics: 'set' })

        expect(result.sql).toBe(
            'SELECT DISTINCT "a2"."id", "a2"."name" ' +
                `FROM (${usersChildSql}) AS "a2"`,
        )
    })

    it('exposes only the projected columns to a wrapping operator', () => {
        const idsAndNames = project(users, 'id', 'name')
        const restricted = restrict(idsAndNames, (row) => equals(row.id, 1))

        const result = toSql(restricted)

        expect(result.sql).toBe(
            'SELECT * FROM (' +
                `SELECT "a2"."id", "a2"."name" FROM (${usersChildSql}) AS "a2"` +
                ') AS "a3" WHERE ("a3"."id" = $1)',
        )
        expect(result.params).toEqual([1])
    })
})

describe('toSql for rename', () => {
    it('aliases the renamed column and passes the rest through', () => {
        const renamed = rename(users, 'country', 'nation')

        const result = toSql(renamed)

        expect(result.sql).toBe(
            'SELECT ' +
                '"a2"."id", "a2"."name", "a2"."age", ' +
                '"a2"."country" AS "nation" ' +
                `FROM (${usersChildSql}) AS "a2"`,
        )
    })

    it('exposes the renamed column to a wrapping operator under its new name', () => {
        const renamed = rename(users, 'country', 'nation')
        const aussies = restrict(renamed, (row) => equals(row.nation, 'AU'))

        const result = toSql(aussies)

        expect(result.sql).toContain('"a3"."nation" = $1')
        expect(result.params).toEqual(['AU'])
    })
})
