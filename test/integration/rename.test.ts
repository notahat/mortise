import { describe, expect, it } from 'vitest'

import { equals, execute, rename, restrict } from '../../src/index.js'
import { users } from '../helpers/schema.js'
import { useTestClient } from '../helpers/test-client.js'

const testClient = useTestClient()

describe('execute rename', () => {
    it('exposes a renamed column to a wrapping restrict', async () => {
        const renamed = rename(users, 'country', 'nation')
        const aussies = restrict(renamed, (row) => equals(row.nation, 'AU'))

        const rows = await execute(aussies, testClient.current())

        expect(rows.map((row) => row.name).sort()).toEqual(['Alice', 'Carol'])
        const alice = rows.find((row) => row.name === 'Alice')
        expect(alice?.nation).toBe('AU')
    })
})
