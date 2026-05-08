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

    // adults  = Alice, Carol, Dan
    // aussies = Alice, Carol
    // UNION (set semantics) deduplicates: 3 rows.
    expect(rows.map((row) => row.name).sort()).toEqual([
      "Alice",
      "Carol",
      "Dan",
    ])
  })

  it("keeps duplicates under bag semantics", async () => {
    const adults = restrict(users, (row) => greaterThan(row.age, 18))
    const aussies = restrict(users, (row) => equals(row.country, "AU"))

    const rows = await execute(union(adults, aussies), testClient.current(), {
      semantics: "bag",
    })

    // UNION ALL keeps duplicates: 5 rows total, Alice and Carol appear twice.
    expect(rows).toHaveLength(5)
    expect(rows.filter((row) => row.name === "Alice").length).toBe(2)
  })
})
