import { describe, expect, it } from 'vitest'

import { equals, execute, join } from '../../src/index.js'
import { roles, users } from '../helpers/schema.js'
import { useTestClient } from '../helpers/test-client.js'

const testClient = useTestClient()

describe('execute join', () => {
    it('joins two relations on a predicate', async () => {
        const usersWithRoles = join(users, roles, (user, role) =>
            equals(user.id, role.user_id),
        )

        const rows = await execute(usersWithRoles, testClient.current())

        // Alice (admin), Carol (admin), Carol (auditor).
        expect(rows).toHaveLength(3)
        const alice = rows.find((row) => row.name === 'Alice')
        expect(alice?.role).toBe('admin')
        const carolRoles = rows
            .filter((row) => row.name === 'Carol')
            .map((row) => row.role)
            .sort()
        expect(carolRoles).toEqual(['admin', 'auditor'])
    })
})
