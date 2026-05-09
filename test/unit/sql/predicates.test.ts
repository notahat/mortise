// SQL emission tests for the boolean-combining and NULL-aware
// predicate builders. The relational operators (restrict, project,
// ...) have their own SQL test files; these tests focus on the
// expression layer.

import { describe, expect, it } from "vitest"

import {
  equals,
  isDistinctFrom,
  isNotDistinctFrom,
  isNotNull,
  isNull,
  literal,
  not,
  or,
  restrict,
  toSql,
} from "../../../src/index.js"
import { users } from "../../helpers/schema.js"
import { usersChildSql } from "../../helpers/expected-sql.js"

describe("toSql for not", () => {
  it("wraps the operand in NOT(...)", () => {
    const filtered = restrict(users, (row) => not(equals(row.country, "AU")))

    const result = toSql(filtered)

    expect(result.sql).toBe(
      `SELECT * FROM (${usersChildSql}) AS "a2" ` +
        'WHERE (NOT ("a2"."country" = $1))',
    )
    expect(result.params).toEqual(["AU"])
  })
})

describe("toSql for or", () => {
  it("joins operands with OR", () => {
    const filtered = restrict(users, (row) =>
      or(equals(row.country, "AU"), equals(row.country, "US")),
    )

    const result = toSql(filtered)

    expect(result.sql).toBe(
      `SELECT * FROM (${usersChildSql}) AS "a2" ` +
        'WHERE (("a2"."country" = $1) OR ("a2"."country" = $2))',
    )
    expect(result.params).toEqual(["AU", "US"])
  })
})

describe("toSql for isNull", () => {
  it("emits IS NULL with no parameter", () => {
    const filtered = restrict(users, (row) => isNull(row.country))

    const result = toSql(filtered)

    expect(result.sql).toBe(
      `SELECT * FROM (${usersChildSql}) AS "a2" WHERE ("a2"."country" IS NULL)`,
    )
    expect(result.params).toEqual([])
  })
})

describe("toSql for isNotNull", () => {
  it("emits IS NOT NULL with no parameter", () => {
    const filtered = restrict(users, (row) => isNotNull(row.country))

    const result = toSql(filtered)

    expect(result.sql).toBe(
      `SELECT * FROM (${usersChildSql}) AS "a2" ` +
        `WHERE ("a2"."country" IS NOT NULL)`,
    )
    expect(result.params).toEqual([])
  })
})

describe("toSql for isDistinctFrom", () => {
  it("emits IS DISTINCT FROM, parameterising the literal", () => {
    const filtered = restrict(users, (row) =>
      isDistinctFrom(row.country, "AU"),
    )

    const result = toSql(filtered)

    expect(result.sql).toBe(
      `SELECT * FROM (${usersChildSql}) AS "a2" ` +
        `WHERE ("a2"."country" IS DISTINCT FROM $1)`,
    )
    expect(result.params).toEqual(["AU"])
  })
})

describe("toSql for isNotDistinctFrom", () => {
  it("emits IS NOT DISTINCT FROM, supports an explicit NULL literal", () => {
    const filtered = restrict(users, (row) =>
      isNotDistinctFrom(row.country, literal<string | null>(null)),
    )

    const result = toSql(filtered)

    expect(result.sql).toBe(
      `SELECT * FROM (${usersChildSql}) AS "a2" ` +
        `WHERE ("a2"."country" IS NOT DISTINCT FROM $1)`,
    )
    expect(result.params).toEqual([null])
  })
})
