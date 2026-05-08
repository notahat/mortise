import { describe, expect, it } from 'vitest'

import { table, toSql } from '../../../src/index.js'

interface UsersRow {
    id: number
    name: string
    age: number
    country: string | null
}

describe('toSql for a base table', () => {
    it('emits SELECT with the explicit column list and quoted identifiers', () => {
        const users = table<UsersRow>('users', ['id', 'name', 'age', 'country'])

        const result = toSql(users)

        expect(result.sql).toBe('SELECT "id", "name", "age", "country" FROM "users"')
        expect(result.params).toEqual([])
    })

    it('escapes embedded double quotes in identifiers', () => {
        const odd = table<{ 'a"b': number }>('weird"name', ['a"b'])

        const result = toSql(odd)

        expect(result.sql).toBe('SELECT "a""b" FROM "weird""name"')
    })
})
