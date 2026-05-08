import { describe, expect, it } from 'vitest'

import { execute, product } from '../../src/index.js'
import { roles, users } from '../helpers/schema.js'
import { useTestClient } from '../helpers/test-client.js'

const testClient = useTestClient()

describe('execute product', () => {
    it('returns the cartesian product of two relations', async () => {
        const usersAndRoles = product(users, roles)

        const rows = await execute(usersAndRoles, testClient.current())

        // 4 users * 3 roles = 12 rows.
        expect(rows).toHaveLength(12)
        // Each combined row carries columns from both sides.
        const sample = rows[0]
        expect(sample).toHaveProperty('id')
        expect(sample).toHaveProperty('name')
        expect(sample).toHaveProperty('user_id')
        expect(sample).toHaveProperty('role')
    })
})
