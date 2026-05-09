// Row types and base Relation values for the sandbox console. Mirrors
// the schema in sandbox/fixture.sql. Kept structurally identical to
// test/helpers/schema.ts so anything documented or demonstrated against
// the test schema works the same way at the sandbox prompt.

import { table } from "../src/index.js"

export interface UsersRow {
  id: number
  name: string
  age: number
  country: string | null
}

export interface RolesRow {
  user_id: number
  role: string
}

export interface EnrollmentsRow {
  student_id: number
  course: string
}

export interface RequiredCoursesRow {
  course: string
}

export const users = table<UsersRow>("users", ["id", "name", "age", "country"])
export const roles = table<RolesRow>("roles", ["user_id", "role"])
export const enrollments = table<EnrollmentsRow>("enrollments", [
  "student_id",
  "course",
])
export const requiredCourses = table<RequiredCoursesRow>("required_courses", [
  "course",
])
