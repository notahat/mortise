import { describe, expect, it } from 'vitest'

import { product, table, toSql } from '../../../src/index.js'
import { roles, users } from '../../helpers/schema.js'
import { rolesChildSql, usersChildSql } from '../../helpers/expected-sql.js'

describe('toSql for product', () => {
    it('emits a CROSS JOIN of the two children, wrapped under a single alias', () => {
        const usersAndRoles = product(users, roles)

        const result = toSql(usersAndRoles)

        expect(result.sql).toBe(
            'SELECT * FROM (' +
                `SELECT * FROM (${usersChildSql}) AS "a3" ` +
                `CROSS JOIN (${rolesChildSql}) AS "a4"` +
                ') AS "a5"',
        )
        expect(result.params).toEqual([])
    })

    it('throws when the two sides share a column name', () => {
        const left = table<{ shared: number }>('left_table', ['shared'])
        const right = table<{ shared: number }>('right_table', ['shared'])

        expect(() => product(left, right)).toThrow(/shared column.*"shared"/)
    })
})
