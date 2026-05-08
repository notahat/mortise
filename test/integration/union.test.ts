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
  it("combines rows from both sides under bag semantics, keeping duplicates", async () => {
    const adults = restrict(users, (row) => greaterThan(row.age, 18))
    const aussies = restrict(users, (row) => equals(row.country, "AU"))

    const rows = await execute(union(adults, aussies), testClient.current())

    // adults  = Alice, Carol, Dan
    // aussies = Alice, Carol
    // UNION ALL keeps duplicates: 5 rows total, Alice and Carol appear twice.
    expect(rows).toHaveLength(5)
    expect(rows.filter((row) => row.name === "Alice").length).toBe(2)
  })

  it("deduplicates rows under set semantics", async () => {
    const adults = restrict(users, (row) => greaterThan(row.age, 18))
    const aussies = restrict(users, (row) => equals(row.country, "AU"))

    const rows = await execute(union(adults, aussies), testClient.current(), {
      semantics: "set",
    })

    expect(rows.map((row) => row.name).sort()).toEqual([
      "Alice",
      "Carol",
      "Dan",
    ])
  })
})
