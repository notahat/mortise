// A pg Client connected to the rhubarb_test database, scoped to the
// calling test file. Call `useTestClient()` once at the top level
// of a test module; it registers `beforeAll`/`afterAll` hooks that
// connect once before the file's tests run and disconnect once
// after. Tests reach the live client through the returned accessor.

import { Client } from 'pg'
import { afterAll, beforeAll } from 'vitest'

export function useTestClient(): { current: () => Client } {
    let client: Client | undefined
    beforeAll(async () => {
        client = new Client({ database: 'rhubarb_test' })
        await client.connect()
    })
    afterAll(async () => {
        await client?.end()
        client = undefined
    })
    return {
        current: () => {
            if (client === undefined) {
                throw new Error('test client is not initialised')
            }
            return client
        },
    }
}
