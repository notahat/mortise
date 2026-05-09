// Compile-time contract tests for the `Operand` type. Comparison
// builders (equals, greaterThan, ...) reject raw `null` and
// `undefined` to catch the common bug of writing
// `equals(col, null)` when the user meant `isNull(col)`. Nullable
// column references and other Expression operands remain allowed.
//
// The test bodies don't run anything meaningful — the assertions
// are TypeScript checks. `@ts-expect-error` directives turn into
// errors when the line below them does *not* error, so these tests
// fail at typecheck time if the block is removed or weakened.

import { describe, it } from "vitest"

import { equals, greaterThan, restrict } from "../../src/index.js"
import { users } from "../helpers/schema.js"

describe("Operand type-block", () => {
  it("rejects raw null in equals", () => {
    restrict(users, (row) =>
      // @ts-expect-error — raw null is blocked; use isNull instead
      equals(row.country, null),
    )
  })

  it("rejects raw undefined in equals", () => {
    restrict(users, (row) =>
      // @ts-expect-error — raw undefined is blocked
      equals(row.country, undefined),
    )
  })

  it("rejects raw null in greaterThan", () => {
    restrict(users, (row) =>
      // @ts-expect-error — block applies to all comparison builders
      greaterThan(row.age, null),
    )
  })

  it("allows nullable column compared to non-null literal", () => {
    restrict(users, (row) => equals(row.country, "AU"))
  })

  it("allows non-null column compared to non-null literal", () => {
    restrict(users, (row) => greaterThan(row.age, 18))
  })
})
