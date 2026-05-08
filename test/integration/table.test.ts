import { describe, expect, it } from 'vitest'

import { execute } from '../../src/index.js'
import { users } from '../helpers/schema.js'
import { useTestClient } from '../helpers/test-client.js'

const testClient = useTestClient()

describe('execute against a base table', () => {
    it('returns every seeded row with the declared row shape', async () => {
        const rows = await execute(users, testClient.current())

        expect(rows).toHaveLength(4)

        const alice = rows.find((row) => row.name === 'Alice')
        expect(alice).toEqual({ id: 1, name: 'Alice', age: 30, country: 'AU' })
    })

    it('preserves SQL NULL as JS null in the result', async () => {
        const rows = await execute(users, testClient.current())

        const dan = rows.find((row) => row.name === 'Dan')
        expect(dan?.country).toBeNull()
    })
})
