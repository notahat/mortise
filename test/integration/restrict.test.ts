import { describe, expect, it } from 'vitest'

import {
    and,
    equals,
    execute,
    greaterThan,
    restrict,
} from '../../src/index.js'
import { users } from '../helpers/schema.js'
import { useTestClient } from '../helpers/test-client.js'

const testClient = useTestClient()

describe('execute restrict', () => {
    it('returns only rows that satisfy a restrict predicate', async () => {
        const adults = restrict(users, (row) => greaterThan(row.age, 18))

        const rows = await execute(adults, testClient.current())

        expect(rows.map((row) => row.name).sort()).toEqual([
            'Alice',
            'Carol',
            'Dan',
        ])
    })

    it('combines restrict predicates with and', async () => {
        const aussieAdults = restrict(users, (row) =>
            and(greaterThan(row.age, 18), equals(row.country, 'AU')),
        )

        const rows = await execute(aussieAdults, testClient.current())

        expect(rows.map((row) => row.name).sort()).toEqual(['Alice', 'Carol'])
    })

    it('preserves the row type through chained restricts', async () => {
        const adults = restrict(users, (row) => greaterThan(row.age, 18))
        const aussieAdults = restrict(adults, (row) =>
            equals(row.country, 'AU'),
        )

        const rows = await execute(aussieAdults, testClient.current())

        expect(rows.find((row) => row.name === 'Alice')).toEqual({
            id: 1,
            name: 'Alice',
            age: 30,
            country: 'AU',
        })
    })
})
