# M8 — NULL and three-valued logic

## Context

Classical relational algebra assumes total functions and 2-valued
logic. SQL has NULL and 3-valued logic. M8 is the first milestone
where rhubarb meets SQL on that divergence and has to make decisions
about it.

The goal is **not** to make rhubarb a NULL-safe query builder. The
goal is to **name the cliff** — surface SQL's behaviour explicitly,
add the operators needed to talk about NULL coherently, and document
where SQL and RA disagree on the meaning of equality. See
`docs/notes-null-and-three-valued-logic.md` for the conceptual
material.

## Decisions

Reached via a `/grill-me` session. The "why" lives in the notes doc.

1. **Pragmatic stance.** Don't encode 3VL in expression types. Catch
   the most common bug (`null` literal in `equals`); document the
   rest.
2. **Builders shipping in M8**: `isNull`, `isNotNull`, `or`, `not`,
   `isDistinctFrom`, `isNotDistinctFrom`. Other comparison expansion
   (`lessThan`, `notEquals`, `coalesce`, `in`) is deferred to a
   later expression-vocabulary milestone.
3. **Type-block on `Operand`** uses Approach A: reject raw
   `null`/`undefined` in the value spelling; nullable Expression
   references are allowed.

   ```ts
   type Operand<ValueType> =
     | Expression<ValueType>
     | (ValueType extends null | undefined ? never : ValueType)
   ```

   Inherited automatically by `equals`, `greaterThan`, and any future
   comparison builder.
4. **Strict `isNull` / `isNotNull`**: only accept
   `Expression<ValueType | null>`, no raw values. Catches dead-code
   NULL checks on NOT NULL columns.
5. **Set-semantics divergence**: documented only. No code knob.
   SQL doesn't offer "UNION but NULLs are distinct," and inventing
   one would lie about the language.
6. **Schema change**: add `(5, 'Eve', 50, NULL)` to the seed data so
   we have two NULL-country rows, enough to demonstrate NULL
   collapsing in set operations.

## Scope

**In M8:**

- The six new builders above.
- The `Operand` type-block.
- Schema: one extra seed row.
- Type-level tests for the blocks.
- Unit tests for SQL emission of each new builder.
- Integration tests demonstrating the cliff.
- The notes doc.

**Not in M8 (deferred):**

- `lessThan`, `lessThanOrEqual`, `greaterThanOrEqual`, `notEquals`.
- `coalesce`, `in`, `between`, `like`.
- `assumeNotNull` / explicit type-level narrowing (the explicit
  narrowing escape hatch discussed in M8 prep). Add only if real
  demand emerges.
- Aggregate behaviour with NULLs (no aggregation yet).
- Outer join NULL flow (no outer joins yet).

## Implementation order

Five commits. Each follows TDD — failing test first, run the suite as
a discrete step before committing.

### Commit 1: type-block on `Operand`

Tightening, not adding. Isolated so any breakage in existing tests is
instantly attributable.

1. Add type-only tests asserting:
   - `equals(u.country, null)` does not compile.
   - `equals(u.country, undefined)` does not compile.
   - `greaterThan(u.age, null)` does not compile (block inherits).
   - `equals(u.country, 'AU')` still compiles (nullable column ref
     plus non-null literal is fine).
2. Update the `Operand` type definition to reject raw
   `null`/`undefined`.
3. Run the full test suite to confirm nothing relied on the old
   permissive type.

### Commit 2: `not` and `or` builders

Boolean-logic completion of `and`. Co-shipped because shipping `not`
without `or` would leave the surface lopsided.

1. Failing unit test for `not` SQL emission.
2. Add `not` builder (unary, takes `Expression<boolean>`) and
   emit case (`NOT (operand)`).
3. Failing unit test for `or` SQL emission.
4. Add `or` builder (variadic, mirrors `and`) and emit case
   (`(a OR b OR c)`).
5. Run full test suite.

### Commit 3: `isNull` and `isNotNull` builders

Strict signatures: only accept `Expression<ValueType | null>`.

1. Failing unit tests for SQL emission.
2. Failing type-only tests asserting `isNull(u.id)` and
   `isNotNull(u.id)` do not compile (id is NOT NULL).
3. Add builders and emit cases (`IS NULL` / `IS NOT NULL`).
4. Run full test suite.

### Commit 4: `isDistinctFrom` and `isNotDistinctFrom` builders

NULL-aware 2VL comparison. Binary, accepts `Operand<ValueType>` on
both sides. The type-block's null exclusion still applies — pass
`literal<ValueType | null>(null)` if a NULL operand is needed.

1. Failing unit tests for SQL emission.
2. Add builders and emit cases (`IS DISTINCT FROM` /
   `IS NOT DISTINCT FROM`).
3. Run full test suite.

Open subquestion: do we want a separate non-blocked `Operand`-style
type for these operators? Probably not for M8 — `literal<T | null>(null)`
covers the use case. Revisit if the verbosity bites.

### Commit 5: schema change and integration tests

1. Add `(5, 'Eve', 50, NULL)` to `test/fixtures/schema.sql`.
2. Confirm existing integration tests still pass (Eve is additional
   data, doesn't break anything).
3. Add integration tests covering the cliff:

   - `equals(u.country, 'AU')` → `[Alice, Carol]`.
   - `not(equals(u.country, 'AU'))` → `[Bob]`. **The cliff.** Comment
     in the test naming why Dan and Eve are excluded.
   - `or(equals(u.country, 'AU'), isNull(u.country))` → `[Alice,
     Carol, Dan, Eve]`.
   - `isNull(u.country)` → `[Dan, Eve]`.
   - `isNotNull(u.country)` → `[Alice, Bob, Carol]`.
   - `isNotDistinctFrom(u.country, literal<string | null>(null))` →
     `[Dan, Eve]`. NULL matches NULL.
   - `isDistinctFrom(u.country, literal('AU'))` → `[Bob, Dan, Eve]`.
     Catches NULL countries as "different from AU" (where
     `not(equals(...))` would silently exclude them under 3VL).
   - Set-op test: `union` of two relations, both projecting
     `country`, both containing NULL rows; result has exactly one
     NULL row. Confirms NULL deduplication under set semantics.

4. Run full test suite.

### After implementation: review the notes doc

The explainer (`docs/notes-null-and-three-valued-logic.md`) is
committed alongside this plan, *before* implementation begins. After
the five implementation commits land, re-read the notes doc against
the shipped behaviour and follow up with corrections if anything
diverged. Any README update for the cliff is optional and probably
unnecessary — the README is for the operator surface, the notes doc
is the place to send curious readers.

## Verification

End of M8:

1. `npm test` is green.
2. `npx tsc --noEmit` is green, including the type-only tests asserting
   the block.
3. Each integration test demonstrates a single, named cliff
   behaviour; the test names read as a tour of the surface.
4. `docs/notes-null-and-three-valued-logic.md` is committed and
   covers: 3VL truth tables, the two notions of equality, when to
   use `isDistinctFrom`/`isNotDistinctFrom`, and the rationale for
   not encoding 3VL in types.

## Open questions for follow-on milestones

These came up during M8 prep but are explicitly out of scope:

- **Explicit narrowing operator** (`assumeNotNull` or similar).
  Discussed and deferred. Add only if real demand emerges.
- **`isDistinctFrom` operand type**. We're using `Operand<ValueType>`
  inherited from comparison builders, which means raw `null` is still
  blocked. The intended escape is `literal<T | null>(null)`. If this
  reads as awkward, consider a per-operator operand type that allows
  raw null for these specifically.
- **Comparison vocabulary expansion** (`lessThan`, etc.) — its own
  milestone. M8's type-block on `Operand` will apply automatically.
- **Aggregation, outer joins, subqueries** — each has its own NULL
  story (`COUNT` skipping NULLs, outer joins introducing NULLs from
  NOT NULL columns, `IN (..., NULL)` returning NULL on no-match).
  Confront when the milestone arrives.
