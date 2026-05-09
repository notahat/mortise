# M7 — Type tightening — status

The original plan called for an M7 milestone of "type tightening":
making `project`, `rename`, `product`, and `join` propagate row types
precisely, with codegen-emitted `Table<Name, Row>` plus operator
generics giving end-to-end inference.

When we sat down to plan the work, most of M7 turned out to already
be done. This note records what shipped where, and the three
residual opportunities we deliberately skipped.

## What got absorbed into earlier milestones

- **`project` returns `Relation<Pick<RowType, SelectedKeys[number]>>`**
  — landed in M3 with the `Prettify` polish so editor hovers display
  the result as a flat object literal.
- **`rename` returns `Relation<Omit<RowType, FromKey> & {[K in ToKey]:
  RowType[FromKey]}>`** — landed in M3.
- **`product` and `join` return `Relation<LeftRow & RightRow>`** —
  landed in M4. Each side's `RowProxy` is precisely typed inside the
  predicate.
- **`union`/`difference` pin both sides to the same `RowType`** —
  landed in M5.
- **`restrict` passes `RowType` through unchanged** — landed in M2.
- **`execute<RowType>` returns `Promise<RowType[]>`** — landed in M1.
- **Codegen emits `table<UsersRow>("users", [...])`** — landed in
  M6. The row type is the type parameter; the table name lives at
  the value level.

End-to-end inference works as a consequence: composing any chain of
operators yields a result type the compiler tracks precisely. No
runtime changes were needed.

## What was deliberately not done

### Pinning the table name at the type level

`Table<Name, Row>` (with `Name extends string` literal) was
prototyped after M6 and rolled back. The TypeScript constraints on
partial type-argument lists with the `const` modifier made the API
shape choices awkward — either users had to name the table twice
(`table<UsersRow, "users">("users", [...])`) or the literal got
widened to `string`, defeating the purpose. The benefit was mostly
cosmetic (nicer error messages, unbuilt features around qualified
column refs), and the cost was real friction in everyday usage.
Decision: not worth it for the value delivered.

### Three residual type-tightening opportunities

While reviewing M7, we identified three places where the type system
*could* catch a bug it currently doesn't. We chose to skip all three.

1. **`rename` with a colliding target name.** `rename(users,
   'country', 'name')` type-checks fine (the resulting intersection
   silently merges) and emits invalid SQL. A type-level constraint
   on `ToKey` would catch it.
2. **`product`/`join` with shared column names.** Caught at runtime
   today by an `Error` thrown from `product`'s constructor. A
   branded-error type would surface the issue at compile time.
3. **`union`/`difference` column-set mismatches.** Both sides are
   `Relation<RowType>` so the row types agree, but the runtime
   `columns` arrays can disagree. Caught at runtime by
   `assertSameColumnSet`. A type-level check would require
   reflecting the column set in the Relation type itself.

### Why we skipped them

- **The type machinery doesn't teach RA, it teaches TypeScript.**
  Branded-error types and conditional-key exclusions are TS wizardry
  that doesn't make the algebra clearer. For a project whose purpose
  is to walk up to RA cliffs, the safety net doesn't pay rent on the
  goal.
- **The bugs are loud, not silent.** `rename` to an existing name
  produces broken SQL on the first run; `product` of overlapping
  relations throws at runtime with a clear message. A user hits the
  error once, learns the rule, moves on. Compare with NULL/3VL,
  where bugs *are* silent — exactly why M8 was worth the type
  effort.
- **Nothing downstream depends on them.** M9 (division), aggregation,
  ordering, outer joins — none get easier with tighter operator
  types here. Skipping doesn't accumulate technical debt.

The honest tradeoff being declined: a user trying to build a
production-grade query layer on mortise would have to learn these
footguns the hard way. Acceptable cost for the audience. If the
project ever pivots toward "use this seriously," these become
reasonable items to revisit — and the code comment on `product`
already flags the open design question.

## Status

**M7 is closed.** No code changes shipped under this milestone
beyond what was already absorbed into M2–M6. Move on to M9.
