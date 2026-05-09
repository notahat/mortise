# mortise

A TypeScript library for writing Postgres queries as relational-algebra
expressions and getting typed rows back.

The goal is to feel the shape of relational algebra by implementing it
faithfully — including the places where it doesn't translate cleanly to
SQL. Operators are Codd's classical six (restrict, project, rename,
union, difference, product), plus join as derived, plus division. The
library defaults to set semantics, matching the algebra; bag semantics
is opt-in.

## The sandbox console

The fastest way to play with mortise is the bundled REPL. Clone the
repo, then:

```
$ npm install
$ npm run sandbox
mortise sandbox connected to mortise_sandbox
tables: users, roles, enrollments, requiredCourses
try: await run(users)
mortise> await run(restrict(users, (row) => greaterThan(row.age, 30)))
[ … 23 rows … ]
mortise> await run(join(users, roles, (user, role) => equals(user.id, role.user_id)))
[ … ]
```

In scope at the prompt: every value exported from the mortise barrel
(operators, builders, `execute`, `toSql`, `pipe`); the four pre-built
table relations (`users`, `roles`, `enrollments`, `requiredCourses`)
matching the sandbox schema; a `run(relation)` wrapper that calls
`execute(relation, client)` so you don't have to thread a client
through every call; and the raw `client` itself for escape-hatch
`client.query(...)` SQL.

The sandbox uses its own database (`mortise_sandbox`), separate from
both your own databases and the test suite's `mortise_test`. It is
dropped and recreated from `sandbox/fixture.sql` on every start, so a
session always begins from a known seed. Connection follows the
standard libpq environment variables, the same ones the test suite
uses.

## Setup

Declare a relation with `table`, supplying the row type and the column
list:

```ts
import { table } from "mortise"

interface UsersRow {
  id: number
  name: string
  age: number
  country: string | null
}

const users = table<UsersRow>("users", ["id", "name", "age", "country"])
```

To run a query against Postgres, hand the relation and a `pg` `Client`
or `Pool` to `execute`:

```ts
import { Client } from "pg"
import { execute } from "mortise"

const client = new Client({ database: "my_database" })
await client.connect()

const rows = await execute(users, client)
// rows: UsersRow[]
```

To inspect the emitted SQL without running it, use `toSql`:

```ts
import { toSql } from "mortise"

const { sql, params } = toSql(users)
```

`toSql` is part of the public API on purpose — reading the SQL a query
compiles to is one of the most useful ways to learn what the operators
do.

## Operators

The examples below assume `users` is in scope as defined above, and
`roles` as:

```ts
interface RolesRow {
  user_id: number
  role: string
}

const roles = table<RolesRow>("roles", ["user_id", "role"])
```

### restrict

Filter a relation to rows satisfying a boolean predicate. The predicate
lambda receives a column proxy; combine its column refs with the
expression builders (`equals`, `greaterThan`, `and`, `literal`) to
build a boolean expression.

```ts
import { equals, greaterThan, restrict } from "mortise"

const adults = restrict(users, (row) => greaterThan(row.age, 18))
const aussies = restrict(users, (row) => equals(row.country, "AU"))
```

### project

Narrow a relation to a chosen subset of columns. The result row type is
narrowed accordingly.

```ts
import { project } from "mortise"

const idsAndNames = project(users, "id", "name")
// Relation<{ id: number; name: string }>
```

Under set semantics (the default) the emitted SQL uses
`SELECT DISTINCT`, so projecting onto a non-key subset drops duplicates.

### rename

Rename a single column. The result row type substitutes the new key for
the old.

```ts
import { rename } from "mortise"

const renamed = rename(users, "country", "nation")
// Relation<{ id: number; name: string; age: number; nation: string | null }>
```

### product

Cartesian product of two relations — every row of `left` paired with
every row of `right`. The two sides must have disjoint column names; if
any collide, rename one side first.

```ts
import { product } from "mortise"

const usersAndRoles = product(users, roles)
// 5 users × 3 roles = 15 rows
```

### join

Restrict over a product. The predicate receives one column proxy per
side, named by the user.

```ts
import { equals, join } from "mortise"

const usersWithRoles = join(users, roles, (user, role) =>
  equals(user.id, role.user_id),
)
```

### union

Combine rows from two relations of the same row type. Under set
semantics (the default) duplicates are removed; under bag semantics
they are kept.

```ts
import { union } from "mortise"

const adultsOrAussies = union(adults, aussies)
```

### difference

Rows in `left` that are not in `right`. Both sides must have the same
row type.

```ts
import { difference } from "mortise"

const adultsButNotAussies = difference(adults, aussies)
```

### divide

For each combination of result columns in the dividend, returns it
only when every row of the divisor appears paired with it. The
divisor's columns must be a strict subset of the dividend's; the
result has the dividend's columns minus the divisor's.

```ts
import { divide } from "mortise"

interface EnrollmentsRow {
  student_id: number
  course: string
}
interface RequiredCoursesRow {
  course: string
}
const enrollments = table<EnrollmentsRow>("enrollments", [
  "student_id",
  "course",
])
const requiredCourses = table<RequiredCoursesRow>("required_courses", [
  "course",
])

const studentsTakingAllRequired = divide(enrollments, requiredCourses)
// "for each student, are they enrolled in every required course?"
```

Division has no native SQL counterpart — it's the operator where
relational algebra most visibly exceeds SQL's idiomatic vocabulary.
See `docs/notes-division.md` for the full story.

## Predicates

The expression builders that go inside `restrict` and `join`.
Builders accept either an `Expression` (a column reference, or
another builder's output) or a raw JS value (auto-wrapped as a
`Literal`). Raw `null` and `undefined` are blocked at the type
level; pass `literal<T | null>(null)` if a NULL operand is genuinely
needed.

In the snippets below, `row` is the column proxy passed by
`restrict` to its predicate lambda — each property is a
`ColumnRef`.

### Comparison

```ts
import { equals, greaterThan } from "mortise"

equals(row.country, "AU")
greaterThan(row.age, 18)
```

`equals` and `greaterThan` use SQL's `=` and `>`, which return NULL
when either operand is NULL (three-valued logic).

### Boolean combinators

```ts
import { and, not, or } from "mortise"

and(greaterThan(row.age, 18), equals(row.country, "AU"))
or(equals(row.country, "AU"), equals(row.country, "US"))
not(equals(row.country, "AU"))
```

`and` and `or` are variadic. All three follow SQL's three-valued
logic — `not(NULL)` is NULL, not TRUE, which is a frequent source
of surprise.

### NULL-aware

These return TRUE or FALSE (never NULL), so they're the right tool
when a NULL operand mustn't make a predicate vanish.

```ts
import { isDistinctFrom, isNotDistinctFrom, isNotNull, isNull } from "mortise"

isNull(row.country)
isNotNull(row.country)

// 2-valued-logic inequality. NULL counts as a value equal to itself,
// so `isDistinctFrom(NULL, NULL)` is FALSE and `isDistinctFrom(NULL,
// 1)` is TRUE. Use this for change detection and any predicate
// where NULL on one side shouldn't silently hide rows.
isDistinctFrom(row.country, "AU")

// 2-valued-logic equality. The complement of isDistinctFrom; aligns
// with the notion of equality SQL's set operations use (UNION,
// EXCEPT, DISTINCT all treat NULL = NULL as TRUE).
isNotDistinctFrom(row.country, literal<string | null>(null))
```

`isNull` and `isNotNull` only accept nullable expressions —
calling them on a `NOT NULL` column is rejected at compile time
as dead code.

The interaction between `equals`, `not`, and NULL is the most
common surprise in this corner of the library. See
`docs/notes-null-and-three-valued-logic.md` for the cliff in
detail.

### `literal`

Wrap a raw value in an `Expression` explicitly. Mostly only needed
when a builder's type-block rejects the raw form — passing a NULL
literal, for example.

```ts
import { literal } from "mortise"

literal<string | null>(null)
```

## Composing with pipe

For longer chains, `pipe` reads top-to-bottom. Each step is a
`Relation -> Relation` lambda; the resulting Relation tree is identical
to the equivalent nested expression — pipe is purely an ergonomic
layer.

```ts
import { equals, greaterThan, pipe, project, restrict } from "mortise"

const aussieAdultIdsAndNames = pipe(
  users,
  (rel) => restrict(rel, (row) => greaterThan(row.age, 18)),
  (rel) => restrict(rel, (row) => equals(row.country, "AU")),
  (rel) => project(rel, "id", "name"),
)
```

## Set vs bag semantics

Set semantics is the default because it matches what the algebra means:
projecting `country` produces _the set of_ countries, not the multiset.
Opt into bag semantics — SQL's natural behaviour — by passing
`{ semantics: "bag" }` to `toSql` or `execute`:

```ts
const rows = await execute(project(users, "country"), client, {
  semantics: "bag",
})
// 5 rows: AU, US, AU, NULL, NULL — duplicates kept
```

The flag affects three operators:

- `project` drops the `SELECT DISTINCT`, so duplicates pass through.
- `union` emits `UNION ALL` instead of `UNION`.
- `difference` emits `EXCEPT ALL` instead of `EXCEPT`.

## How the code is organised

Mortise follows the functional core, imperative shell pattern. The
two pure layers are where the algebra lives; the imperative layers
exist only because we eventually have to talk to a database.

- **`src/core/`** — the pure algebraic core. `relation.ts` defines
  the `Relation` ADT (one variant per operator); `expression.ts`
  defines the `Expression` ADT for predicates. `operators.ts` and
  `builders.ts` are the user-facing factories that build nodes of
  those types. `column-proxy.ts` is the proxy passed to predicate
  lambdas.
- **`src/sql/`** — the pure tree-to-SQL emitter. Walks a `Relation`
  tree bottom-up and produces a SQL string plus a parameter array.
  No database, no I/O.
- **`src/runtime/`** — the imperative shell. `execute.ts` is the
  only file in the library that touches a Postgres client.
- **`src/codegen/`** — the dev-time CLI (`mortise-introspect`) that
  reads a live schema and emits typed `table(...)` declarations.

A trace through `restrict(users, (row) => equals(row.country, "AU"))`:

1. `users` is a `TableRelation` node, built by `table(...)`.
2. `restrict(users, ...)` builds a `RestrictRelation` whose
   `predicate` field is an `Expression` tree (a `Call` node wrapping
   a `ColumnRef` and a `Literal`).
3. `toSql(...)` walks the tree. `emitTable` returns
   `SELECT ... FROM "users" AS "a1"`; `emitRestrict` wraps that in
   `SELECT * FROM (...) AS "a2" WHERE ...` and emits the predicate
   against the alias map.
4. `execute(...)` calls `toSql`, then `client.query(sql, params)`,
   then casts the rows back to the declared row type.
