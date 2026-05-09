# Mortise — Relational Algebra over Postgres in TypeScript

## Context

A personal exploration project. The goal is to build a TypeScript library
that lets us write Postgres queries as relational-algebra expressions and
get typed rows back. The point is **learning RA by implementing it
faithfully**, and deliberately following the algebra into the places where
it doesn't translate cleanly to SQL — set-vs-bag semantics, three-valued
logic and NULL, division, structural equality on tuples, etc. Finding
those cliffs is part of the value, not a problem to solve.

The repo at `/Users/notahat/src/mortise` is currently empty.

## Locked-in design decisions

- **API shape:** nested function calls. `project(restrict(users, u => gt(u.age, 18)), 'id', 'name')` reads inside-out, like π*{id,name}(σ*{age>18}(Users)). Intermediate relations bound to names when nesting gets deep.
- **RA flavor:** start with Codd's six (restrict, project, rename, union, difference, product) + join as derived. Aggregation, group-by, order, limit are deliberately out of scope for now.
- **Predicates:** lambda over a column proxy. `restrict(users, u => and(gt(u.age, 18), eq(u.country, 'AU')))`. The proxy yields `ColumnRef` values; combinators (`gt`, `eq`, `and`, `or`, `not`, `lit`, `isNull`) build expression-tree values. Expressions are first-class data, not closures.
- **Scope:** reads only. No writes.
- **Driver:** `pg` (node-postgres).
- **Runtime:** Node + npm, ESM only.
- **Tests:** Vitest. Integration tests connect to a local Postgres on `localhost`, against a **dedicated database we create and own** (e.g. `mortise_test`). Never reuse an existing database. Setup creates the database (idempotently — drop and recreate, or `CREATE IF NOT EXISTS` then truncate); teardown can leave it in place for inspection.
- **Schema introspection:** dev-time CLI (`mortise-introspect`) reads `pg_catalog`/`information_schema`, emits a TS file the user imports. No introspection at app startup.
- **SQL visibility:** first-class. `toSql(relation)` returns `{ sql, params }` without executing. Every unit test uses it.

## Open design questions (deferred, not resolved)

These are intentionally left open — we'll meet them as we go. Each one is
a candidate for the "RA cliff" exploration.

- **Set vs bag semantics.** RA is set-based; SQL is bag-based. Likely default to bag, with `{ semantics: 'set' }` flag on `toSql`/`execute` that triggers `DISTINCT`, `UNION`, `EXCEPT`. Decide for real after milestone 4.
- **NULL and three-valued logic.** Likely forbid `null` in comparison builders at the type level; force `isNull`/`isNotNull`. Confront in milestone 7.
- **Type-inference ambition.** Pay-as-you-go. Start with `Relation<Row>` everywhere; tighten in milestone 6.
- **Column qualification on product/join.** RA-pure answer: rename first. Probably enforce that, but defer.
- **Subselect wrapping in emitted SQL.** Always wrap in v1; flatten later if it matters.

## Module layout

```
mortise/
  package.json
  tsconfig.json
  src/
    index.ts              # public barrel
    core/                 # pure: no I/O
      relation.ts         # Relation ADT
      expression.ts       # Expression ADT
      column-proxy.ts     # proxy for predicate lambdas
      operators.ts        # restrict, project, rename, union,
                          #   difference, product, join, table()
      builders.ts         # gt, eq, lt, and, or, not, lit, isNull, ...
    sql/                  # pure: Relation tree -> SQL + params
      emit.ts             # toSql() entry point
      emit-relation.ts    # per-operator emission
      emit-expression.ts  # expression emission
      alias.ts            # alias generation
      params.ts           # parameter accumulator
    runtime/              # imperative shell
      execute.ts          # execute(relation, client) -> rows
    codegen/              # CLI
      cli.ts              # entry point: mortise-introspect
      introspect.ts       # SQL against pg_catalog
      emit-types.ts       # write the generated TS file
  test/
    unit/                 # no DB
    integration/          # local Postgres
    fixtures/schema.sql
  bin/
    mortise-introspect    # shim -> dist/codegen/cli.js
```

Functional core: `core/`, `sql/`. Imperative shell: `runtime/`, `codegen/`.

## Core types

```ts
// schema.ts
type Row = Record<string, unknown>
type Table<TName extends string, TRow extends Row> = {
  readonly kind: "Table"
  readonly name: TName
  readonly columns: ReadonlyArray<keyof TRow & string>
  readonly _row?: TRow // phantom for inference
}

// relation.ts — discriminated union, parameterised by row type
type Relation<TRow extends Row = Row> =
  | TableRel<TRow>
  | RestrictRel<TRow>
  | ProjectRel<TRow>
  | RenameRel<TRow>
  | UnionRel<TRow>
  | DifferenceRel<TRow>
  | ProductRel<TRow>
  | JoinRel<TRow>

// expression.ts
type Expression<T = unknown> =
  | { kind: "ColumnRef"; relation: string; column: string; _t?: T }
  | { kind: "Literal"; value: unknown; _t?: T }
  | { kind: "Call"; op: string; args: ReadonlyArray<Expression>; _t?: T }
```

Row type is phantom on `Relation<TRow>`. Each relation node also carries
its column list at runtime (the SQL emitter needs it to build proxies and
wrap subselects).

## Operator signatures

```ts
type Proxy<TRow extends Row> = { [K in keyof TRow]: ColumnRef<TRow[K]> }

table<TName extends string, TRow extends Row>(
  name: TName, columns: ReadonlyArray<keyof TRow & string>
): Relation<TRow>

restrict<TRow extends Row>(
  source: Relation<TRow>,
  predicate: (row: Proxy<TRow>) => Expression<boolean>
): Relation<TRow>

project<TRow extends Row, TKeys extends ReadonlyArray<keyof TRow & string>>(
  source: Relation<TRow>, ...columns: TKeys
): Relation<Pick<TRow, TKeys[number]>>

rename<TRow extends Row, TFrom extends keyof TRow & string, TTo extends string>(
  source: Relation<TRow>, from: TFrom, to: TTo
): Relation<Omit<TRow, TFrom> & { [K in TTo]: TRow[TFrom] }>

union<TRow extends Row>(left: Relation<TRow>, right: Relation<TRow>): Relation<TRow>
difference<TRow extends Row>(left: Relation<TRow>, right: Relation<TRow>): Relation<TRow>

product<TLeft extends Row, TRight extends Row>(
  left: Relation<TLeft>, right: Relation<TRight>
): Relation<TLeft & TRight>

join<TLeft extends Row, TRight extends Row>(
  left: Relation<TLeft>, right: Relation<TRight>,
  predicate: (l: Proxy<TLeft>, r: Proxy<TRight>) => Expression<boolean>
): Relation<TLeft & TRight>
```

Early milestones can loosen most operators to `Relation<Row>` and tighten
in milestone 6. `table` and `project` are tight from the start.

## SQL emission

```ts
toSql(relation: Relation, options?: { semantics?: 'set' | 'bag' })
  : { sql: string; params: unknown[] }
```

Bottom-up walk of the `Relation` tree. Each node yields
`{ sql, alias, columns }`; parents wrap children in subselects with fresh
aliases. Parameters accumulate via a builder.

Per-operator strategy:

- `Table` → `SELECT cols FROM tbl AS aN`
- `Restrict` → `SELECT * FROM (<child>) aN WHERE <expr>`
- `Project` → `SELECT cols FROM (<child>) aN` (set-vs-bag decision lives here)
- `Rename` → `SELECT old AS new, ... FROM (<child>) aN`
- `Union` → `(<l>) UNION [ALL] (<r>)`
- `Difference` → `(<l>) EXCEPT [ALL] (<r>)`
- `Product` → `SELECT * FROM (<l>) al CROSS JOIN (<r>) ar`
- `Join` desugars to `restrict(product(...))` before emission

Set-vs-bag is a single flag on the emit context, not on the relation
tree. Relations stay semantics-agnostic.

Expression emission: `ColumnRef` → `"alias"."col"`; `Literal` → `$N` and
push to params; `Call` → dispatch by `op` name.

## Execution

```ts
execute<TRow extends Row>(
  relation: Relation<TRow>,
  client: pg.Client | pg.Pool,
  options?: { semantics?: 'set' | 'bag' }
): Promise<TRow[]>
```

Calls `toSql`, runs `client.query(sql, params)`, returns
`result.rows as TRow[]`. The cast is the trust point: codegen-emitted row
types must match the live schema.

## Codegen CLI

```
mortise-introspect --url postgres://... --schema public --out src/db/tables.ts
```

Queries `information_schema.columns` (and pg_catalog later for richer
type mapping). Type map: `text`/`varchar` → `string`, `integer`/`bigint`
→ `number`, `boolean` → `boolean`, `timestamptz` → `Date`, `jsonb` →
`unknown`. Nullable columns become `T | null`.

Emitted file:

```ts
// AUTO-GENERATED by mortise-introspect. Do not edit.
import { table } from "mortise"

export type UsersRow = {
  id: number
  name: string
  age: number
  country: string | null
}
export const users = table<"users", UsersRow>("users", [
  "id",
  "name",
  "age",
  "country",
])
```

## Milestones

Each milestone ends with passing tests and a commit. TDD for behavior
changes — write the failing test first.

**M1. Thinnest slice — query a table, get typed rows.** `package.json`,
`tsconfig.json`, deps (`pg`, `vitest`, `typescript`, `@types/pg`).
`Relation` ADT with just the `Table` variant. `table()` factory. SQL
emission for the `Table` node only. `execute()`. Test setup script that
creates a dedicated `mortise_test` database on `localhost` (drop +
recreate to ensure a clean slate) and applies
`test/fixtures/schema.sql`. One unit test asserting `toSql(users)`
returns the expected SQL. One integration test executing `users`
against the test DB, asserting rows come back with the right TS row
type. No operators, no builders, no proxy yet.
_Acceptance: `execute(users, client)` runs against the `mortise_test`
database and returns `UsersRow[]`._

**M2. Restrict + first builders.** Add `Restrict` to the relation ADT,
the column proxy, builders (`lit`, `eq`, `gt`, `and`), and the
`restrict()` operator. Emitter learns to wrap a child in
`SELECT * FROM (...) WHERE ...`. Expression emission lands here
(`ColumnRef`, `Literal`, `Call`).
_Acceptance: `restrict(users, u => gt(u.age, 18))` runs and returns
matching rows._

**M3. Project, rename.** Add operators + emitters. Land the
`{ semantics }` flag on `toSql`/`execute` with default `'bag'`. Document
the open question in code.

**M4. Product, join.** Implement `product`, then `join` as
`restrict(product(...))`. Tests for cartesian behavior. Alias collision
handling in the emitter.

**M5. Union, difference.** Both `UNION`/`UNION ALL` and `EXCEPT`/`EXCEPT
ALL` paths exercised by the semantics flag. Tests assert chosen SQL
under each setting.

**M6. Codegen CLI.** `mortise-introspect` standalone. Integration test:
seed a known schema, run the CLI, assert the emitted file compiles and
its constants drive a query test.

**M7. Type tightening.** Make `project`, `rename`, `product`, `join`
propagate row types precisely. Codegen-emitted `Table<Name, Row>` plus
operator generics give end-to-end inference. No runtime changes.

**M8. NULL and three-valued logic.** `isNull`, `isNotNull`. Type-level
forbid `null` in `eq`/`gt`/etc. Tests for NULL semantics.

**M9. Division (the cliff).** Implement RA division. Document the SQL
expansion (double-NOT-EXISTS or GROUP-BY/HAVING). Partly a writeup; the
point is naming the cliff.

## Critical files (M1)

- `/Users/notahat/src/mortise/package.json`
- `/Users/notahat/src/mortise/tsconfig.json`
- `/Users/notahat/src/mortise/src/index.ts`
- `/Users/notahat/src/mortise/src/core/relation.ts`
- `/Users/notahat/src/mortise/src/core/operators.ts` (just `table()`)
- `/Users/notahat/src/mortise/src/sql/emit.ts` (`Table` node only)
- `/Users/notahat/src/mortise/src/runtime/execute.ts`
- `/Users/notahat/src/mortise/test/setup.ts` (creates/resets `mortise_test` DB, applies schema)
- `/Users/notahat/src/mortise/test/unit/sql/emit.test.ts`
- `/Users/notahat/src/mortise/test/integration/execute.test.ts`
- `/Users/notahat/src/mortise/test/fixtures/schema.sql`

## Verification

End of M1 — the bar for "step 1 done":

1. `npm install` succeeds.
2. `npm test` (or its setup hook) creates the `mortise_test` database on localhost, applies `test/fixtures/schema.sql`, and seeds users.
3. `npm test` runs both unit and integration suites green.
4. Unit: `toSql(users)` returns the expected SQL string and empty params.
5. Integration: `execute(users, client)` against `mortise_test` returns the rows with TS row type `UsersRow[]`.
6. `npx tsc --noEmit` passes.
7. Re-running `npm test` from a clean state succeeds (the DB setup is idempotent).

Each later milestone adds its own unit and integration tests; each ends
with `npm test` green and a commit.

## Process notes

- Plan committed to the project before starting M1 (per global CLAUDE.md).
- Each milestone reviewed and committed at the end.
- TDD where behavior changes; types-only changes can skip tests.
- Functions ≤ 35 lines; functional core / imperative shell honored.
