import { describe, expect, it } from "vitest"

import { difference, toSql } from "../../../src/index.js"
import { users } from "../../helpers/schema.js"

// Same alias layout as union.test.ts: inner a1 / a2, canonicalising
// wraps a3 / a4, outer wrap a5.

const usersChildA1 =
  'SELECT "a1"."id", "a1"."name", "a1"."age", "a1"."country" FROM "users" AS "a1"'
const usersChildA2 =
  'SELECT "a2"."id", "a2"."name", "a2"."age", "a2"."country" FROM "users" AS "a2"'

const leftCanonical =
  'SELECT "a3"."id", "a3"."name", "a3"."age", "a3"."country" ' +
  `FROM (${usersChildA1}) AS "a3"`
const rightCanonical =
  'SELECT "a4"."id", "a4"."name", "a4"."age", "a4"."country" ' +
  `FROM (${usersChildA2}) AS "a4"`

describe("toSql for difference", () => {
  it("emits EXCEPT by default (set semantics)", () => {
    const result = toSql(difference(users, users))

    expect(result.sql).toBe(
      `SELECT * FROM ((${leftCanonical}) EXCEPT (${rightCanonical})) AS "a5"`,
    )
    expect(result.params).toEqual([])
  })

  it("emits EXCEPT ALL under bag semantics", () => {
    const result = toSql(difference(users, users), { semantics: "bag" })

    expect(result.sql).toBe(
      `SELECT * FROM ((${leftCanonical}) EXCEPT ALL (${rightCanonical})) AS "a5"`,
    )
  })
})
