# rhubarb

A TypeScript library for writing Postgres queries as relational-algebra
expressions and getting typed rows back.

The goal is to feel the shape of relational algebra by implementing it
faithfully — including the places where it doesn't translate cleanly to
SQL. Operators are Codd's classical six (restrict, project, rename,
union, difference, product) plus join as derived. The library defaults
to set semantics, matching the algebra; bag semantics is opt-in.

## Setup

Declare a relation with `table`, supplying the row type and the column
list:

```ts
import { table } from "rhubarb"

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
import { execute } from "rhubarb"

const client = new Client({ database: "my_database" })
await client.connect()

const rows = await execute(users, client)
// rows: UsersRow[]
```

To inspect the emitted SQL without running it, use `toSql`:

```ts
import { toSql } from "rhubarb"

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
import { equals, greaterThan, restrict } from "rhubarb"

const adults = restrict(users, (row) => greaterThan(row.age, 18))
const aussies = restrict(users, (row) => equals(row.country, "AU"))
```

### project

Narrow a relation to a chosen subset of columns. The result row type is
narrowed accordingly.

```ts
import { project } from "rhubarb"

const idsAndNames = project(users, "id", "name")
// Relation<{ id: number; name: string }>
```

Under set semantics (the default) the emitted SQL uses
`SELECT DISTINCT`, so projecting onto a non-key subset drops duplicates.

### rename

Rename a single column. The result row type substitutes the new key for
the old.

```ts
import { rename } from "rhubarb"

const renamed = rename(users, "country", "nation")
// Relation<{ id: number; name: string; age: number; nation: string | null }>
```

### product

Cartesian product of two relations — every row of `left` paired with
every row of `right`. The two sides must have disjoint column names; if
any collide, rename one side first.

```ts
import { product } from "rhubarb"

const usersAndRoles = product(users, roles)
// 4 users × 3 roles = 12 rows
```

### join

Restrict over a product. The predicate receives one column proxy per
side, named by the user.

```ts
import { equals, join } from "rhubarb"

const usersWithRoles = join(users, roles, (user, role) =>
  equals(user.id, role.user_id),
)
```

### union

Combine rows from two relations of the same row type. Under set
semantics (the default) duplicates are removed; under bag semantics
they are kept.

```ts
import { union } from "rhubarb"

const adultsOrAussies = union(adults, aussies)
```

### difference

Rows in `left` that are not in `right`. Both sides must have the same
row type.

```ts
import { difference } from "rhubarb"

const adultsButNotAussies = difference(adults, aussies)
```

## Composing with pipe

For longer chains, `pipe` reads top-to-bottom. Each step is a
`Relation -> Relation` lambda; the resulting Relation tree is identical
to the equivalent nested expression — pipe is purely an ergonomic
layer.

```ts
import { equals, greaterThan, pipe, project, restrict } from "rhubarb"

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
// 4 rows: AU, US, AU, NULL — duplicates kept
```

The flag affects three operators:

- `project` drops the `SELECT DISTINCT`, so duplicates pass through.
- `union` emits `UNION ALL` instead of `UNION`.
- `difference` emits `EXCEPT ALL` instead of `EXCEPT`.
