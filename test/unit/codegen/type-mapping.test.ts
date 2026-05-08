import { describe, expect, it } from "vitest"

import { pgTypeToTypeScript } from "../../../src/codegen/type-mapping.js"

describe("pgTypeToTypeScript", () => {
  it("maps text and varchar variants to string", () => {
    expect(pgTypeToTypeScript("text")).toBe("string")
    expect(pgTypeToTypeScript("character varying")).toBe("string")
    expect(pgTypeToTypeScript("uuid")).toBe("string")
  })

  it("maps integer kinds to number", () => {
    expect(pgTypeToTypeScript("integer")).toBe("number")
    expect(pgTypeToTypeScript("smallint")).toBe("number")
    expect(pgTypeToTypeScript("real")).toBe("number")
    expect(pgTypeToTypeScript("double precision")).toBe("number")
  })

  it("maps wide numerics to string (pg returns them as strings)", () => {
    expect(pgTypeToTypeScript("bigint")).toBe("string")
    expect(pgTypeToTypeScript("numeric")).toBe("string")
  })

  it("maps boolean to boolean", () => {
    expect(pgTypeToTypeScript("boolean")).toBe("boolean")
  })

  it("maps timestamp and date variants to Date", () => {
    expect(pgTypeToTypeScript("timestamp")).toBe("Date")
    expect(pgTypeToTypeScript("timestamp with time zone")).toBe("Date")
    expect(pgTypeToTypeScript("timestamp without time zone")).toBe("Date")
    expect(pgTypeToTypeScript("date")).toBe("Date")
  })

  it("maps json and jsonb to unknown", () => {
    expect(pgTypeToTypeScript("json")).toBe("unknown")
    expect(pgTypeToTypeScript("jsonb")).toBe("unknown")
  })

  it("falls back to unknown for unrecognised types", () => {
    expect(pgTypeToTypeScript("hstore")).toBe("unknown")
    expect(pgTypeToTypeScript("ARRAY")).toBe("unknown")
    expect(pgTypeToTypeScript("USER-DEFINED")).toBe("unknown")
  })
})
