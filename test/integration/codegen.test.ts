import { describe, expect, it } from "vitest"

import { emitTables } from "../../src/codegen/emit-types.js"
import { introspect } from "../../src/codegen/introspect.js"
import { useTestClient } from "../helpers/test-client.js"

const testClient = useTestClient()

describe("introspect", () => {
  it("returns metadata for every table in the public schema", async () => {
    const tables = await introspect(testClient.current(), "public")

    const tableNames = tables.map((row) => row.name).sort()
    expect(tableNames).toEqual([
      "enrollments",
      "required_courses",
      "roles",
      "users",
    ])
  })

  it("captures column names, types, and nullability for users", async () => {
    const tables = await introspect(testClient.current(), "public")

    const users = tables.find((row) => row.name === "users")
    expect(users?.columns).toEqual([
      { name: "id", type: "integer", nullable: false },
      { name: "name", type: "text", nullable: false },
      { name: "age", type: "integer", nullable: false },
      { name: "country", type: "text", nullable: true },
    ])
  })
})

describe("emitTables on the introspected schema", () => {
  it("produces interfaces and table constants matching the live schema", async () => {
    const tables = await introspect(testClient.current(), "public")

    const code = emitTables(tables)

    expect(code).toContain("export interface UsersRow {")
    expect(code).toContain("country: string | null")
    expect(code).toContain(
      'export const users = table<UsersRow>("users", ["id", "name", "age", "country"])',
    )
    expect(code).toContain("export interface RolesRow {")
    expect(code).toContain(
      'export const roles = table<RolesRow>("roles", ["user_id", "role"])',
    )
  })
})
