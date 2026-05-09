import { describe, expect, it } from "vitest"

import {
  difference,
  equals,
  execute,
  greaterThan,
  restrict,
} from "../../src/index.js"
import { users } from "../helpers/schema.js"
import { useTestClient } from "../helpers/test-client.js"

const testClient = useTestClient()

describe("execute difference", () => {
  it("returns rows in left that are not in right", async () => {
    const adults = restrict(users, (row) => greaterThan(row.age, 18))
    const aussies = restrict(users, (row) => equals(row.country, "AU"))

    const rows = await execute(
      difference(adults, aussies),
      testClient.current(),
    )

    // adults  = Alice, Carol, Dan, Eve
    // aussies = Alice, Carol
    // adults - aussies = Dan, Eve
    expect(rows.map((row) => row.name).sort()).toEqual(["Dan", "Eve"])
  })
})
