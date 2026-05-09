// Reusable SQL fragments referenced by the unit tests. These are
// the SQL emitted for the base tables when no operator wraps them;
// most operator tests assert on a string built around one of them,
// so keeping them in one place reduces drift if Table emit changes.

export const usersChildSql =
  'SELECT "a1"."id", "a1"."name", "a1"."age", "a1"."country" ' +
  'FROM "users" AS "a1"'

export const rolesChildSql =
  'SELECT "a2"."user_id", "a2"."role" FROM "roles" AS "a2"'

// Helper for the divide tests: the dividend (`enrollments`) is
// emitted twice, once for the outer SELECT and once for the
// correlated inner subquery, so the alias index is parameterised.
export const enrollmentsChildSqlAt = (aliasIndex: number) =>
  `SELECT "a${aliasIndex}"."student_id", "a${aliasIndex}"."course" ` +
  `FROM "enrollments" AS "a${aliasIndex}"`

export const requiredCoursesChildSqlAt = (aliasIndex: number) =>
  `SELECT "a${aliasIndex}"."course" ` +
  `FROM "required_courses" AS "a${aliasIndex}"`
