import { describe, expect, it } from "vitest"

import {
  equals,
  execute,
  greaterThan,
  restrict,
  union,
} from "../../src/index.js"
import { users } from "../helpers/schema.js"
import { useTestClient } from "../helpers/test-client.js"

const testClient = useTestClient()

describe("execute union", () => {
  it("deduplicates rows by default (set semantics)", async () => {
    const adults = restrict(users, (row) => greaterThan(row.age, 18))
    const aussies = restrict(users, (row) => equals(row.country, "AU"))

    const rows = await execute(union(adults, aussies), testClient.current())

    // adults  = Alice, Carol, Dan, Eve
    // aussies = Alice, Carol
    // UNION (set semantics) deduplicates: 4 rows.
    expect(rows.map((row) => row.name).sort()).toEqual([
      "Alice",
      "Carol",
      "Dan",
      "Eve",
    ])
  })

  it("keeps duplicates under bag semantics", async () => {
    const adults = restrict(users, (row) => greaterThan(row.age, 18))
    const aussies = restrict(users, (row) => equals(row.country, "AU"))

    const rows = await execute(union(adults, aussies), testClient.current(), {
      semantics: "bag",
    })

    // UNION ALL keeps duplicates: 6 rows total, Alice and Carol appear twice.
    expect(rows).toHaveLength(6)
    expect(rows.filter((row) => row.name === "Alice").length).toBe(2)
  })
})
