// Integration tests for division. The fixture mirrors the textbook
// example from docs/notes-division.md:
//
//   Enrollments       Required
//     1 algebra         algebra
//     1 calculus        calculus
//     1 logic
//     2 algebra
//     2 calculus
//     3 algebra
//
// Division asks "for each student, are they enrolled in every required
// course?" — Alice (1) and Bob (2) qualify; Carol (3) is missing
// calculus; Dan and Eve have no enrollments at all.

import { describe, expect, it } from "vitest"

import {
  divide,
  equals,
  execute,
  project,
  restrict,
} from "../../src/index.js"
import { enrollments, requiredCourses } from "../helpers/schema.js"
import { useTestClient } from "../helpers/test-client.js"

const testClient = useTestClient()

describe("execute divide — the textbook case", () => {
  it("returns students enrolled in every required course", async () => {
    const studentsTakingAllRequired = divide(enrollments, requiredCourses)

    const rows = await execute(studentsTakingAllRequired, testClient.current())

    expect(rows.map((row) => row.student_id).sort()).toEqual([1, 2])
  })
})

describe("execute divide — empty divisor edge case", () => {
  it("returns the full A-projection of the dividend (RA's standard)", async () => {
    // For every Y in ∅, (X, Y) ∈ R is vacuously true. So R ÷ ∅ should
    // return every distinct X-projection of R. Dan and Eve are absent
    // from enrollments, so they don't appear; Alice, Bob, and Carol do.
    const emptyRequired = restrict(requiredCourses, (row) =>
      equals(row.course, "nonexistent"),
    )
    const studentsTakingEverythingInNothing = divide(
      enrollments,
      emptyRequired,
    )

    const rows = await execute(
      studentsTakingEverythingInNothing,
      testClient.current(),
    )

    expect(rows.map((row) => row.student_id).sort()).toEqual([1, 2, 3])
  })
})

describe("execute divide — divisor narrower than the textbook case", () => {
  it("filters down further when the divisor demands more", async () => {
    // Use the dividend's full set of enrolled courses (algebra,
    // calculus, logic) as the divisor. Only Alice is enrolled in all
    // three.
    const everyEnrolledCourse = project(enrollments, "course")
    const studentsTakingEveryCourse = divide(enrollments, everyEnrolledCourse)

    const rows = await execute(
      studentsTakingEveryCourse,
      testClient.current(),
    )

    expect(rows.map((row) => row.student_id)).toEqual([1])
  })
})
