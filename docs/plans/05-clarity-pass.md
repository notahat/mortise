# Clarity pass — review-driven cleanups

## Context

A code-and-doc review of the post-M9 codebase surfaced four
opportunities to make the project easier to understand for a fresh
reader. None change behaviour; all are about reducing the
comprehension tax of reading the source.

The four items, in the order we'll do them:

1. **README and architecture** — fill the documentation gap left by
   M8 / M9 (NULL operators, `divide`) and add a top-level "how the
   code is organised" section so a reader doesn't have to
   reverse-engineer the layout from `src/`. _(Review items 4 + 5,
   bundled.)_
2. **Drop the `_rowType` / `_valueType` phantoms.** Every `Relation`
   and `Expression` interface carries a `_rowType?` (or
   `_valueType?`) field that's never read or written. The generic
   parameter is anchored by the `columns` array (or by the
   surrounding emitter machinery), so the phantom is dead weight.
   _(Review item 1.)_
3. **Collapse `Row` and `AnyRow` into one type.** `relation.ts`
   currently exports `Row = object` (the bound) and uses an internal
   `AnyRow = Record<string, any>` (the default). The split exists for
   a real interface-vs-type-alias compatibility reason, but it costs
   the reader on every `Relation<RowType extends Row = AnyRow>`
   declaration. Pick one type, document it once. _(Review item 2.)_
4. **Split `src/sql/emit.ts`.** At 466 lines the file mixes alias /
   context plumbing, dispatch, eight per-operator emitters, and the
   expression layer. Split into the layout the original plan called
   for: `emit.ts` (entry + dispatch + shared helpers),
   `emit-relation.ts` (per-operator), `emit-expression.ts`
   (expression layer). Optionally also turn `emitCall`'s switch into
   a small operator table. _(Review item 3.)_

## Scope

**In:**

- All four items above.
- Necessary follow-on edits in tests / imports if a phantom removal
  or type rename perturbs anything.

**Out:**

- The smaller observations from the review (codegen folder rename,
  `CallOperator` typed union, `Operand` export status, `pipe.ts`
  location, the republish-onto-child SQL flattening). Worth doing
  later but each is its own decision.
- Updating `notes-future-directions.md` and the M1 plan doc for
  staleness — explicitly out of scope per the user's call.

## Commits

Four commits, smallest-first. Each ends with a green test run as a
discrete step before the commit.

### Commit 1: README and architecture overview

Doc-only. No code changes.

1. **README — predicates section.** Pull the inline mention of
   `equals`/`greaterThan`/`and` out from under `restrict` into its
   own "Predicates" section. Cover the full surface:
   - Comparison: `equals`, `greaterThan`.
   - Boolean combinators: `and`, `or`, `not`.
   - NULL-aware: `isNull`, `isNotNull`, `isDistinctFrom`,
     `isNotDistinctFrom`.
   - Wrapping: `literal`.
   - One-line pointer to `docs/notes-null-and-three-valued-logic.md`
     for the cliff.
2. **README — `divide` operator.** Add a `divide` subsection after
   `difference`. Use the enrollments / required-courses example;
   one-line pointer to `docs/notes-division.md`.
3. **README — architecture section.** Add a short "How the code is
   organised" section (3 paragraphs + a 5-line trace through one
   example):
   - `core/` — pure ADT, builders, column proxy.
   - `sql/` — pure tree-to-SQL emitter.
   - `runtime/` and `codegen/` — imperative shell.
   - Trace: `restrict(users, ...)` → `RestrictRelation` node →
     `toSql` walks the tree → `emitRestrict` produces
     `SELECT * FROM (...) WHERE ...`.

No tests touched; run `npm test` and `npm run format:check` before
committing as a sanity check.

### Commit 2: Drop the `_rowType` and `_valueType` phantoms

Pure deletion. The risk is "TypeScript loses inference somewhere" —
mitigated by running the full test + typecheck after.

1. Remove `readonly _rowType?: RowType` from each interface in
   `src/core/relation.ts` (8 interfaces).
2. Remove `readonly _valueType?: ValueType` from each interface in
   `src/core/expression.ts` (3 interfaces).
3. Update the file-level comments that mention the phantoms (the
   header in `relation.ts` and the header in `expression.ts`).
4. `npm run typecheck` to confirm no inference regressions.
5. `npm test` to confirm runtime is unaffected.

If typecheck fails (i.e. some `Relation<X>` collapses or widens
without the phantom), document the case and put the phantom back on
just the affected interfaces. The expectation, having traced the
inference paths, is that nothing breaks — the `columns` array
already references `RowType` and the predicate / source fields
reference `Expression`, so the parameter is anchored.

### Commit 3: Collapse `Row` and `AnyRow`

1. In `src/core/relation.ts`:
   - Replace `Row = object` and `AnyRow = Record<string, any>` with
     a single `Row = Record<string, any>` (exported).
   - Update each `<RowType extends Row = AnyRow>` to
     `<RowType extends Row = Row>`. Drop the `AnyRow` definition.
   - Update the file-level comment to explain the choice in one
     paragraph: bound is `Record<string, any>` so `keyof RowType &
     string` resolves to `string` for the unparameterised case
     (needed by the emitter's alias map traversal); user-declared
     `interface` row types are still accepted because of how
     TypeScript handles the `any` value position.
2. Spot-check the test files that declare row types as `interface`
   (e.g. `test/helpers/schema.ts`) still compile.
3. `npm run typecheck`, `npm test`.

If the `interface` types now fail (the original reason `Row =
object` was chosen), revert and try a narrower fix: keep `Row =
object` as the exported bound, drop `AnyRow`, and hard-code the
default to `Record<string, any>` inline in each `<RowType extends
Row = Record<string, any>>`. Slightly more verbose at the
declaration site but no second name to remember.

### Commit 4: Split `src/sql/emit.ts`

Mechanical reorganisation, no behaviour change. Order matters:
expression layer first (smallest, fewest cross-deps), then
per-relation, leaving `emit.ts` as the slim entry point.

1. **Create `src/sql/emit-expression.ts`.** Move:
   - `emitExpression`, `emitColumnRef`, `emitLiteral`, `emitCall`.
   - The `qualify` and `quoteIdentifier` helpers (they're shared
     with relation emit; we'll re-import in the relation file).
2. **Create `src/sql/emit-relation.ts`.** Move:
   - `emitRelation` (the dispatch switch).
   - `emitTable`, `emitRestrict`, `emitProject`, `emitRename`,
     `emitProduct`, `emitSetOperation`, `emitDivide`.
   - The `republish`, `canonicalSelect`, and `nextAlias` helpers.
   - `EmittedRelation` interface (only used by the relation
     emitters).
3. **Trim `src/sql/emit.ts` to:**
   - The public types (`Semantics`, `ToSqlOptions`, `EmitResult`).
   - `EmitContext` (passed across both files; lives here as the
     shared shape).
   - `toSql`, the entry point.
   - File-level header explaining the strategy and the file split.
4. **Verify imports.** `src/index.ts` should still re-export
   everything from `./sql/emit.js`; no other public surface
   changes.
5. **Decide on the `emitCall` operator table.** A small refactor
   while the file is open: replace the switch in `emitCall` with a
   `Map<string, (operands: string[]) => string>`. Each entry is one
   line. Adding a new operator becomes one new entry. If this turns
   the function awkward, leave the switch.
6. `npm run typecheck`, `npm test`. (No SQL string output should
   change.)

The original plan also mentioned `alias.ts` and `params.ts`
modules. Those are over-engineering for what's currently 3 lines
each — leave the alias counter and params array on `EmitContext`,
no separate files.

## Verification

End of the pass:

1. `npm test` is green (76 tests, same as before).
2. `npm run typecheck` is green.
3. `npm run format:check` is green.
4. README covers every operator and predicate currently exported,
   plus a "how the code is organised" pointer.
5. `Relation` and `Expression` interfaces no longer carry phantom
   fields.
6. `relation.ts` defines exactly one row-shape type, with a single
   short comment explaining the choice.
7. `src/sql/emit.ts` is under ~100 lines; per-operator emit and
   expression emit live in their own files.

## Open follow-ons (out of scope here, worth tracking)

- Codegen directory naming (`codegen/` vs binary name
  `mortise-introspect`).
- Typed `CallOperator` union to remove the
  builders.ts ↔ emit-expression.ts string duplication.
- Whether `Operand` should stay in the public barrel.
- `pipe.ts` location.
- The republish-onto-child SQL flattening from
  `notes-future-directions.md`.
