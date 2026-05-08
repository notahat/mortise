import { describe, expect, it } from 'vitest'

import { table, toSql } from '../../../src/index.js'
import { users } from '../../helpers/schema.js'
import { usersChildSql } from '../../helpers/expected-sql.js'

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
