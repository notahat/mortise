// Shared row types and base Relation values used across the test
// suite. Mirrors the seed schema in `test/fixtures/schema.sql`.

import { table } from '../../src/index.js'

export interface UsersRow {
    id: number
    name: string
    age: number
    country: string | null
}

export interface RolesRow {
    user_id: number
    role: string
}

export const users = table<UsersRow>('users', ['id', 'name', 'age', 'country'])
export const roles = table<RolesRow>('roles', ['user_id', 'role'])
