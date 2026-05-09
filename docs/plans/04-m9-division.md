# M9 — Division (the cliff)

## Context

Division (÷) is the seventh classical relational-algebra operator (or
the first derived one, depending on which textbook). It answers
questions of the form "find all X such that for every Y in S, the
pair (X, Y) is in R" — a kind of universal quantification over a
finite set.

The classic example: `Enrollments ÷ RequiredCourses` returns the
students who are enrolled in *every* required course.

Division is **the cliff** for a project explicitly framed as "find
where RA and SQL diverge in interesting ways." Three reasons:

1. **No native SQL operator.** Division has to be expanded into one
   of three known SQL idioms (double NOT EXISTS, GROUP BY + HAVING
   COUNT, set difference via NOT EXISTS + EXCEPT). All correct, none
   pretty.
2. **It expresses universal quantification.** SQL natively offers
   existential (`EXISTS`, `IN`); universal has to be encoded as
   `NOT EXISTS NOT`. Division is the operator where this
   asymmetry shows up most clearly.
3. **The expansions disagree on edge cases.** Empty divisor, NULLs in
   match columns, set vs bag semantics — different SQL forms handle
   these differently.

See `docs/notes-division.md` for the conceptual material. This plan
covers the implementation.

## Decisions

Reached via a `/grill-me` session. The "why" lives in the notes doc.

1. **Build the operator, don't just write it up.** Option (b) of the
   three considered: a working `divide(R, S)` operator that emits
   real SQL and runs against the database. Not a full subquery
   infrastructure (option a, too big), not a pure writeup (option c,
   the original plan, leaves nothing concrete to point at).
2. **Set-difference SQL form.** Of the three known expansions:
   - Set difference (`NOT EXISTS (S EXCEPT R_filtered)`) — chosen.
     Easiest to read; the inner is literally "required − this
     candidate's matches"; passes when empty. Reuses our existing
     `EXCEPT` semantics.
   - Double NOT EXISTS — works but reads as a logic puzzle.
   - GROUP BY + HAVING COUNT — needs aggregation, which we don't
     have.
3. **Magic operator, no infrastructure leak.** All the subquery /
   correlation / NOT EXISTS plumbing lives inside `emitDivide` as
   string-building code. Nothing leaks out: no new
   `notExists` builder, no general subquery support in
   `ColumnRef`, no correlated-reference machinery in the alias map.
   The `DivideRelation` node looks like any other Relation from the
   outside.
4. **Always set semantics.** Division is fundamentally a set
   operation. The outer SELECT always emits DISTINCT regardless of
   the `semantics` flag. Trying to invent "bag division" would
   invent semantics that don't exist in any textbook.
5. **Reject zero-result-column case.** If divisor's columns equal
   dividend's columns (so the result has zero columns), the result is
   a "0-column relation" with 0 or 1 rows. This doesn't fit our type
   system or any reasonable use case. Throw at construction time.
6. **Standard NULL handling.** SQL set ops treat NULL = NULL as TRUE
   for dedup, which means two NULL match columns will match each
   other under our EXCEPT-based form. Aligned with RA's
   NULL-as-value intent. Document but don't try to fight.
7. **Schema fixture additions.** Add `enrollments` and
   `required_courses` tables to the test fixture. Small,
   self-contained, mirrors the textbook example.

## Scope

**In M9:**

- The `divide` operator (constructor, AST node, emit case).
- Type signature that pins the divisor's columns to a subset of the
  dividend's.
- Runtime checks: divisor's columns must be a strict subset of
  dividend's; zero-result case rejected.
- Schema fixture: `enrollments` and `required_courses` tables with
  seed data demonstrating the canonical example.
- Unit test for SQL emission.
- Integration test demonstrating end-to-end.
- The notes doc.

**Not in M9 (deferred):**

- General subquery support (`EXISTS`, `IN (subquery)`, scalar
  subqueries).
- Aggregation / GROUP BY / HAVING.
- Alternative emit forms (the GROUP BY or double NOT EXISTS
  versions).
- Optimisation around the duplicate dividend emission.
- Compile-time check that divisor's column types match dividend's
  (the type signature already enforces this; defensive runtime check
  is for completeness).

## Implementation order

Four commits. Each follows TDD — failing test first, run the suite
as a discrete step before committing.

### Commit 1 (this file): plan and notes doc

The plan you're reading, plus `docs/notes-division.md` covering:

- What division is, with the students/courses worked example.
- Formal definition and intuition (inverse of cartesian product).
- The three SQL expansion forms with examples.
- Why set-difference for mortise.
- Edge cases (empty divisor, NULLs, zero-result case).
- Why bag mode is ignored.
- Why this is *the* cliff in the original project plan.

### Commit 2: schema fixture additions

1. Update `test/fixtures/schema.sql` with `enrollments` and
   `required_courses` tables and seed data:
   ```sql
   CREATE TABLE enrollments (
     student_id integer NOT NULL REFERENCES users(id),
     course     text    NOT NULL
   );

   CREATE TABLE required_courses (
     course text PRIMARY KEY
   );

   INSERT INTO enrollments (student_id, course) VALUES
     (1, 'algebra'), (1, 'calculus'), (1, 'logic'),
     (2, 'algebra'), (2, 'calculus'),
     (3, 'algebra');

   INSERT INTO required_courses (course) VALUES
     ('algebra'), ('calculus');
   ```
2. Add row types and `table(...)` declarations to
   `test/helpers/schema.ts`.
3. Confirm the codegen integration test still works (or update its
   expected table list).

Run full test suite before the commit.

### Commit 3: divide implementation + unit test

Order within the commit (TDD):

1. Failing unit test for `divide` SQL emission. Asserts the exact
   set-difference-form SQL we expect, against the fixture relations.
2. **`DivideRelation` ADT variant** in `src/core/relation.ts` —
   stores `dividend`, `divisor`, `columns`.
3. **`divide()` constructor** in `src/core/operators.ts`:
   ```ts
   divide<
     DividendRow extends Row,
     MatchKeys extends keyof DividendRow & string,
   >(
     dividend: Relation<DividendRow>,
     divisor: Relation<{ readonly [K in MatchKeys]: DividendRow[K] }>,
   ): Relation<Prettify<Omit<DividendRow, MatchKeys>>>
   ```
   Plus runtime checks: divisor's columns must be a non-empty subset
   of dividend's; result columns (dividend minus divisor) must be
   non-empty.
4. **`emitDivide` function** in `src/sql/emit.ts`:
   - Emit dividend twice (outer, inner) with separate aliases.
   - Emit divisor once.
   - Build the outer `SELECT DISTINCT <A_cols>` with `WHERE NOT
     EXISTS ( <divisor_cols> EXCEPT <dividend_inner_cols WHERE
     correlation> )`.
   - Wrap in `SELECT * FROM (...) AS aN` for uniformity.
   - Publish the wrapping alias for parents.
5. **`divide` switch case** in `emitRelation` dispatch.
6. Export from `src/index.ts`.

Run full test suite + typecheck.

### Commit 4: integration test

1. Add `test/integration/divide.test.ts` with the canonical example:
   ```ts
   const studentsTakingAllRequired = divide(
     project(enrollments, "student_id", "course"),
     project(requiredCourses, "course"),
   )
   const rows = await execute(studentsTakingAllRequired, ...)
   expect(rows.map(r => r.student_id).sort()).toEqual([1, 2])
   ```
2. Add a second test demonstrating the empty-divisor edge case
   (returns all distinct A-projections of the dividend).
3. Add a third test demonstrating "no-one matches" (returns empty).

Run full test suite.

### After implementation: review the notes doc

Re-read `docs/notes-division.md` against the shipped behaviour. If
anything diverged, follow up. (Same pattern as M8.)

## Verification

End of M9:

1. `npm test` is green.
2. `npm run typecheck` is green.
3. `divide(enrollments, requiredCourses)` returns the right students
   against the live database.
4. The notes doc covers the three SQL forms, the choice of
   set-difference, the edge cases, and why this is the cliff.

## Open questions for follow-on milestones

- **Aggregation / GROUP BY.** Would unlock the second division form
  (`GROUP BY ... HAVING COUNT`). Probably the next milestone after
  M9 if the project keeps going, since aggregation is generally
  useful, not just a division ingredient.
- **Subqueries as first-class infrastructure.** Would unlock real
  `EXISTS`, `IN (subquery)`, and scalar subqueries. Bigger than M9
  by a wide margin. Would also enable a more idiomatic divide
  emit (the double NOT EXISTS form), but division as we'll have it
  works fine.
- **Outer joins.** No relation to division per se, but they're the
  next operator-shaped extension to RA after division. Likely a
  natural follow-on.
