// Compile-time contract tests for `isNull` and `isNotNull`. The
// strict signatures only accept expressions whose value type
// includes null. Calling either on a NOT NULL column is a dead-code
// check; we surface that as a type error so the user knows the
// schema told them otherwise.

import { describe, it } from "vitest"

import { isNotNull, isNull, restrict } from "../../src/index.js"
import { users } from "../helpers/schema.js"

describe("isNull / isNotNull strict typing", () => {
  it("rejects isNull on a NOT NULL column", () => {
    restrict(users, (row) =>
      // @ts-expect-error — id is non-nullable, isNull is dead code
      isNull(row.id),
    )
  })

  it("rejects isNotNull on a NOT NULL column", () => {
    restrict(users, (row) =>
      // @ts-expect-error — age is non-nullable, isNotNull is dead code
      isNotNull(row.age),
    )
  })

  it("allows isNull on a nullable column", () => {
    restrict(users, (row) => isNull(row.country))
  })

  it("allows isNotNull on a nullable column", () => {
    restrict(users, (row) => isNotNull(row.country))
  })
})
