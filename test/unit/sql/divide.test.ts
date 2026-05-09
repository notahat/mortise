import { describe, expect, it } from "vitest"

import { divide, toSql } from "../../../src/index.js"
import { enrollments, requiredCourses } from "../../helpers/schema.js"
import {
  enrollmentsChildSqlAt,
  requiredCoursesChildSqlAt,
} from "../../helpers/expected-sql.js"

describe("toSql for divide", () => {
  it("emits the set-difference form: SELECT DISTINCT ... WHERE NOT EXISTS (S EXCEPT R')", () => {
    const studentsTakingAllRequired = divide(enrollments, requiredCourses)

    const result = toSql(studentsTakingAllRequired)

    // Aliases:
    //   a1 — enrollments table inside the outer dividend emit
    //   a2 — enrollments table inside the inner (correlated) emit
    //   a3 — required_courses table inside the divisor emit
    //   a4 — outer dividend wrapping alias
    //   a5 — inner dividend (correlated) wrapping alias
    //   a6 — divisor wrapping alias
    //   a7 — outer wrapping alias for the whole divide result
    expect(result.sql).toBe(
      'SELECT * FROM (' +
        'SELECT DISTINCT "a4"."student_id" ' +
        `FROM (${enrollmentsChildSqlAt(1)}) AS "a4" ` +
        "WHERE NOT EXISTS (" +
          `SELECT "a6"."course" ` +
          `FROM (${requiredCoursesChildSqlAt(3)}) AS "a6" ` +
          "EXCEPT " +
          `SELECT "a5"."course" ` +
          `FROM (${enrollmentsChildSqlAt(2)}) AS "a5" ` +
          'WHERE "a5"."student_id" = "a4"."student_id"' +
        ")" +
      ') AS "a7"',
    )
    expect(result.params).toEqual([])
  })
})
