import { describe, expect, it } from "vitest"

import { equals, project, restrict, toSql } from "../../../src/index.js"
import { users } from "../../helpers/schema.js"
import { usersChildSql } from "../../helpers/expected-sql.js"

describe("toSql for project", () => {
  it("emits SELECT DISTINCT by default (set semantics)", () => {
    const idsAndNames = project(users, "id", "name")

    const result = toSql(idsAndNames)

    expect(result.sql).toBe(
      'SELECT DISTINCT "a2"."id", "a2"."name" ' +
        `FROM (${usersChildSql}) AS "a2"`,
    )
    expect(result.params).toEqual([])
  })

  it("emits SELECT without DISTINCT under bag semantics", () => {
    const idsAndNames = project(users, "id", "name")

    const result = toSql(idsAndNames, { semantics: "bag" })

    expect(result.sql).toBe(
      `SELECT "a2"."id", "a2"."name" FROM (${usersChildSql}) AS "a2"`,
    )
  })

  it("exposes only the projected columns to a wrapping operator", () => {
    const idsAndNames = project(users, "id", "name")
    const restricted = restrict(idsAndNames, (row) => equals(row.id, 1))

    const result = toSql(restricted, { semantics: "bag" })

    expect(result.sql).toBe(
      "SELECT * FROM (" +
        `SELECT "a2"."id", "a2"."name" FROM (${usersChildSql}) AS "a2"` +
        ') AS "a3" WHERE ("a3"."id" = $1)',
    )
    expect(result.params).toEqual([1])
  })
})
