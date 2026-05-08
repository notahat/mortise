import { describe, expect, it } from "vitest"

import {
  greaterThan,
  pipe,
  project,
  restrict,
  table,
  toSql,
} from "../../src/index.js"

describe("pipe", () => {
  it("returns the value unchanged when no functions are supplied", () => {
    expect(pipe(42)).toBe(42)
  })

  it("applies a single function to the value", () => {
    expect(pipe(2, (n) => n + 1)).toBe(3)
  })

  it("applies functions left to right, threading the type through", () => {
    const result = pipe(
      2,
      (n) => n + 1,
      (n) => n * 10,
      (n) => `result: ${n}`,
    )

    expect(result).toBe("result: 30")
  })

  it("composes RA operators when each step is a Relation lambda", () => {
    interface UsersRow {
      id: number
      name: string
      age: number
    }
    const users = table<UsersRow>("users", ["id", "name", "age"])

    const piped = pipe(
      users,
      (rel) => restrict(rel, (row) => greaterThan(row.age, 18)),
      (rel) => project(rel, "id", "name"),
    )

    // The piped tree should produce the same SQL as the equivalent
    // nested form. Asserting the SQL is enough to show the operators
    // were applied in the expected order with the expected typing.
    const nested = project(
      restrict(users, (row) => greaterThan(row.age, 18)),
      "id",
      "name",
    )

    expect(toSql(piped)).toEqual(toSql(nested))
  })
})
