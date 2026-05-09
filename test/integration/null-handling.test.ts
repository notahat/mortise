// Integration tests demonstrating SQL's three-valued logic and the
// two notions of equality. Each test names a specific cliff
// behaviour. See docs/notes-null-and-three-valued-logic.md for the
// conceptual material; this file is the running demonstration.
//
// Fixture: Alice/AU, Bob/US, Carol/AU, Dan/NULL, Eve/NULL.

import { describe, expect, it } from "vitest"

import {
  equals,
  execute,
  isDistinctFrom,
  isNotDistinctFrom,
  isNotNull,
  isNull,
  literal,
  not,
  or,
  project,
  restrict,
  union,
} from "../../src/index.js"
import { users } from "../helpers/schema.js"
import { useTestClient } from "../helpers/test-client.js"

const testClient = useTestClient()

const namesIn = (rows: ReadonlyArray<{ readonly name: string }>) =>
  rows.map((row) => row.name).sort()

describe("equals on a nullable column (3VL)", () => {
  it("excludes NULL rows because NULL = literal is NULL", async () => {
    const aussies = restrict(users, (row) => equals(row.country, "AU"))

    const rows = await execute(aussies, testClient.current())

    expect(namesIn(rows)).toEqual(["Alice", "Carol"])
  })
})

describe("not(equals(...)) on a nullable column — the cliff", () => {
  it("also excludes NULL rows: NOT NULL is NULL, not TRUE", async () => {
    const notAussies = restrict(users, (row) =>
      not(equals(row.country, "AU")),
    )

    const rows = await execute(notAussies, testClient.current())

    // Most users expect Dan and Eve here. They are excluded because
    // `country = 'AU'` returns NULL for them, and `NOT NULL` is also
    // NULL — neither TRUE. Use isDistinctFrom for NULL-tolerant
    // inequality.
    expect(namesIn(rows)).toEqual(["Bob"])
  })
})

describe("or with isNull to keep NULL rows", () => {
  it("explicitly handles the NULL case alongside the equality", async () => {
    const aussiesOrUnknown = restrict(users, (row) =>
      or(equals(row.country, "AU"), isNull(row.country)),
    )

    const rows = await execute(aussiesOrUnknown, testClient.current())

    expect(namesIn(rows)).toEqual(["Alice", "Carol", "Dan", "Eve"])
  })
})

describe("isNull and isNotNull", () => {
  it("isNull returns rows where the column is NULL", async () => {
    const unknownCountry = restrict(users, (row) => isNull(row.country))

    const rows = await execute(unknownCountry, testClient.current())

    expect(namesIn(rows)).toEqual(["Dan", "Eve"])
  })

  it("isNotNull returns rows where the column has a value", async () => {
    const knownCountry = restrict(users, (row) => isNotNull(row.country))

    const rows = await execute(knownCountry, testClient.current())

    expect(namesIn(rows)).toEqual(["Alice", "Bob", "Carol"])
  })
})

describe("isNotDistinctFrom — NULL matches NULL", () => {
  it("returns rows where the nullable column equals the NULL literal", async () => {
    const matchesNull = restrict(users, (row) =>
      isNotDistinctFrom(row.country, literal<string | null>(null)),
    )

    const rows = await execute(matchesNull, testClient.current())

    // Same effective answer as isNull, but reached via 2VL equality.
    expect(namesIn(rows)).toEqual(["Dan", "Eve"])
  })
})

describe("isDistinctFrom — NULL counts as different", () => {
  it("includes NULL rows when looking for 'different from AU'", async () => {
    const differentFromAu = restrict(users, (row) =>
      isDistinctFrom(row.country, literal("AU")),
    )

    const rows = await execute(differentFromAu, testClient.current())

    // Contrast with not(equals(country, 'AU')), which excludes Dan
    // and Eve. isDistinctFrom is the right tool for change detection
    // and any predicate where NULL on one side shouldn't silently
    // make the result NULL.
    expect(namesIn(rows)).toEqual(["Bob", "Dan", "Eve"])
  })
})

describe("set operations and NULL identity", () => {
  it("union deduplicates two NULL country rows down to one", async () => {
    const earlyCountries = project(
      restrict(users, (row) => not(equals(row.id, 5))),
      "country",
    )
    // earlyCountries contains: AU, US, AU, NULL (from Alice, Bob,
    // Carol, Dan).
    const eveCountry = project(
      restrict(users, (row) => equals(row.id, 5)),
      "country",
    )
    // eveCountry contains: NULL.

    const rows = await execute(
      union(earlyCountries, eveCountry),
      testClient.current(),
    )

    // Both sides contribute a NULL country; under set semantics
    // UNION dedupes them as equal — set operations use 2VL identity
    // on NULL, in contrast with `equals`'s 3VL.
    expect(rows).toHaveLength(3)
    expect(rows.filter((row) => row.country === null)).toHaveLength(1)
  })
})
