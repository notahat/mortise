import { describe, expect, it } from 'vitest'

import { equals, rename, restrict, toSql } from '../../../src/index.js'
import { users } from '../../helpers/schema.js'
import { usersChildSql } from '../../helpers/expected-sql.js'

describe('toSql for rename', () => {
    it('aliases the renamed column and passes the rest through', () => {
        const renamed = rename(users, 'country', 'nation')

        const result = toSql(renamed)

        expect(result.sql).toBe(
            'SELECT ' +
                '"a2"."id", "a2"."name", "a2"."age", ' +
                '"a2"."country" AS "nation" ' +
                `FROM (${usersChildSql}) AS "a2"`,
        )
    })

    it('exposes the renamed column to a wrapping operator under its new name', () => {
        const renamed = rename(users, 'country', 'nation')
        const aussies = restrict(renamed, (row) => equals(row.nation, 'AU'))

        const result = toSql(aussies)

        expect(result.sql).toContain('"a3"."nation" = $1')
        expect(result.params).toEqual(['AU'])
    })
})
