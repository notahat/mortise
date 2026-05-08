import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
    and,
    equals,
    execute,
    greaterThan,
    restrict,
    table,
} from '../../src/index.js'

interface UsersRow {
    id: number
    name: string
    age: number
    country: string | null
}

const users = table<UsersRow>('users', ['id', 'name', 'age', 'country'])

describe('execute against a base table', () => {
    let client: Client

    beforeAll(async () => {
        client = new Client({ database: 'rhubarb_test' })
        await client.connect()
    })

    afterAll(async () => {
        await client.end()
    })

    it('returns every seeded row with the declared row shape', async () => {
        const rows = await execute(users, client)

        expect(rows).toHaveLength(4)

        const alice = rows.find((row) => row.name === 'Alice')
        expect(alice).toEqual({ id: 1, name: 'Alice', age: 30, country: 'AU' })
    })

    it('preserves SQL NULL as JS null in the result', async () => {
        const rows = await execute(users, client)

        const dan = rows.find((row) => row.name === 'Dan')
        expect(dan?.country).toBeNull()
    })

    it('returns only rows that satisfy a restrict predicate', async () => {
        const adults = restrict(users, (row) => greaterThan(row.age, 18))

        const rows = await execute(adults, client)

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

        const rows = await execute(aussieAdults, client)

        expect(rows.map((row) => row.name).sort()).toEqual(['Alice', 'Carol'])
    })

    it('preserves the row type through chained restricts', async () => {
        const adults = restrict(users, (row) => greaterThan(row.age, 18))
        const aussieAdults = restrict(adults, (row) => equals(row.country, 'AU'))

        const rows = await execute(aussieAdults, client)

        expect(rows.find((row) => row.name === 'Alice')).toEqual({
            id: 1,
            name: 'Alice',
            age: 30,
            country: 'AU',
        })
    })
})
