import { describe, expect, it } from 'vitest'

import { equals, join, toSql } from '../../../src/index.js'
import { roles, users } from '../../helpers/schema.js'
import { rolesChildSql, usersChildSql } from '../../helpers/expected-sql.js'

describe('toSql for join', () => {
    it('wraps a CROSS JOIN of the two children in a WHERE on the predicate', () => {
        const productSql =
            'SELECT * FROM (' +
            `SELECT * FROM (${usersChildSql}) AS "a3" ` +
            `CROSS JOIN (${rolesChildSql}) AS "a4"` +
            ') AS "a5"'

        const usersAndRoles = join(users, roles, (user, role) =>
            equals(user.id, role.user_id),
        )

        const result = toSql(usersAndRoles)

        expect(result.sql).toBe(
            `SELECT * FROM (${productSql}) AS "a6" ` +
                'WHERE ("a6"."id" = "a6"."user_id")',
        )
        expect(result.params).toEqual([])
    })
})
