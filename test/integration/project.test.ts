import { describe, expect, it } from 'vitest'

import { execute, project } from '../../src/index.js'
import { users } from '../helpers/schema.js'
import { useTestClient } from '../helpers/test-client.js'

const testClient = useTestClient()

describe('execute project', () => {
    it('returns rows narrowed to the projected columns', async () => {
        const idsAndNames = project(users, 'id', 'name')

        const rows = await execute(idsAndNames, testClient.current())

        const alice = rows.find((row) => row.name === 'Alice')
        expect(alice).toEqual({ id: 1, name: 'Alice' })
    })

    it('keeps duplicate values under default bag semantics', async () => {
        const countries = project(users, 'country')

        const rows = await execute(countries, testClient.current())

        expect(rows).toHaveLength(4)
    })

    it('removes duplicate rows under set semantics', async () => {
        const countries = project(users, 'country')

        const rows = await execute(countries, testClient.current(), {
            semantics: 'set',
        })

        const countryValues = rows
            .map((row) => row.country)
            .sort((left, right) => {
                if (left === null) return -1
                if (right === null) return 1
                return left < right ? -1 : left > right ? 1 : 0
            })
        expect(countryValues).toEqual([null, 'AU', 'US'])
    })
})
