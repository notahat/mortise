import { describe, expect, it } from "vitest"

import { table, toSql, union } from "../../../src/index.js"
import { users } from "../../helpers/schema.js"

// Each side of a union goes through two layers of wrapping in the
// emitted SQL: the inner alias for the child's emit, and the outer
// alias used to canonicalise the column order. With self-union of
// `users`, the inner aliases are a1 / a2; the outer canonicalising
// aliases are a3 / a4; the final wrap is a5.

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

describe("toSql for union", () => {
  it("emits UNION ALL by default (bag semantics)", () => {
    const result = toSql(union(users, users))

    expect(result.sql).toBe(
      `SELECT * FROM ((${leftCanonical}) UNION ALL (${rightCanonical})) AS "a5"`,
    )
    expect(result.params).toEqual([])
  })

  it("emits UNION under set semantics", () => {
    const result = toSql(union(users, users), { semantics: "set" })

    expect(result.sql).toBe(
      `SELECT * FROM ((${leftCanonical}) UNION (${rightCanonical})) AS "a5"`,
    )
  })

  it("throws when the two sides have different column sets", () => {
    interface AB {
      a: number
      b: number
    }
    const left = table<AB>("left_table", ["a", "b"])
    const right = table<AB>("right_table", ["a"])

    expect(() => union(left, right)).toThrow(/column.*"b"/)
  })
})
