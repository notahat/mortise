# Notes — NULL and three-valued logic

How rhubarb handles NULL, why some queries surprise people, and what
the operators mean.

## The cliff in two minutes

Classical relational algebra (Codd's six) assumes total functions and
2-valued logic. Every value is something; every comparison is true or
false.

SQL has NULL. NULL doesn't mean "no value" — it means "unknown
value." That changes the logic. Predicates can return TRUE, FALSE, or
NULL. This is **3-valued logic** (3VL), and it leaks into every
operator that touches a nullable column.

Key consequences:

- `x = NULL` is `NULL`, not `FALSE`. SQL's `WHERE` keeps rows where
  the predicate is `TRUE`, so NULL and FALSE both exclude. The
  practical effect — NULL rows are excluded — looks like equality
  returning false, but it isn't, and the difference matters as soon
  as you wrap the comparison in `NOT`.
- `NULL = NULL` is `NULL`. Two unknowns aren't equal *or* unequal.
- `NOT NULL` (the logical operator on a NULL value) is `NULL`.
  `NOT (country = 'AU')` excludes rows where country IS 'AU' *and*
  rows where country IS NULL — almost never what the writer
  expected.
- Three-valued logical truth tables:

  | a | b | a AND b | a OR b |
  |---|---|---------|--------|
  | TRUE | NULL | NULL | TRUE |
  | FALSE | NULL | FALSE | NULL |
  | NULL | NULL | NULL | NULL |

- `UNION`, `EXCEPT`, `DISTINCT`, and `GROUP BY` all treat
  `NULL = NULL` as TRUE — two NULLs collapse into one for
  deduplication. This is a **different** notion of equality from
  `=`.

That last point is the deepest cliff. SQL gives you two notions of
equality that disagree on NULL, and it doesn't tell you when you're
using which.

## rhubarb's stance

We picked the pragmatic option. The expression types do not encode
3VL; predicates always have type `Expression<boolean>` regardless of
whether their operands are nullable. We catch the single most common
NULL bug at the type level and leave the rest of the cliff visible to
the user.

Why not encode 3VL in types? Three reasons:

1. **It's invasive.** Every comparison builder needs nullable/non-null
   overloads; every logical operator needs overloads for the
   four combinations of `boolean` and `boolean | null`; the noise
   propagates into every user-written predicate.
2. **It doesn't enable any new query.** It's pure type-tracking: it
   makes the 3VL visible in IDE hovers, but doesn't change what you
   can compute or what runs.
3. **The point of the project is to surface cliffs, not paper over
   them.** Type-level 3VL would let users avoid thinking about it
   most of the time. The pedagogical loss is real.

What we *do* enforce at the type level:

- **Raw `null` and `undefined` are blocked in comparison operands.**
  `equals(u.country, null)` does not compile. The user is forced to
  use `isNull` instead, which is the operator that actually means
  what they wanted.
- **`isNull` and `isNotNull` only accept nullable expressions.**
  `isNull(u.id)` on a NOT NULL column is rejected at compile time as
  dead code.

Everything else — the 3VL leaking through `not`, the disagreement
between `=` and `UNION` on NULL identity, the surprising emptiness of
`not(equals(nullable, value))` — is left to the user to know about.
This document is where they find out.

## The operator vocabulary

Six builders touch the NULL story. Three use SQL's 3VL; three use
2VL with NULL-as-equal.

### 3-valued logic operators

These follow SQL's `=` / `!=` semantics. Comparisons involving NULL
return NULL.

- **`equals(a, b)`** → `(a = b)`. NULL on either side gives NULL.
- **`greaterThan(a, b)`** → `(a > b)`. Same NULL behaviour.
- **`not(x)`** → `NOT (x)`. NULL flips to NULL.
- **`and(a, b, ...)`** → `(a AND b AND ...)`. 3VL truth table.
- **`or(a, b, ...)`** → `(a OR b OR ...)`. 3VL truth table.

These will make NULL rows mysteriously vanish from results when
combined with `not`, and will return surprising NULL values when
combined with `not`/`and`/`or` over nullable columns.

### NULL-aware operators

These never return NULL. They give clean true/false answers.

- **`isNull(x)`** → `(x IS NULL)`. TRUE iff x is NULL.
- **`isNotNull(x)`** → `(x IS NOT NULL)`. TRUE iff x is not NULL.
- **`isDistinctFrom(a, b)`** → `(a IS DISTINCT FROM b)`. TRUE iff
  a and b differ, treating NULL as a value equal to itself.
- **`isNotDistinctFrom(a, b)`** → `(a IS NOT DISTINCT FROM b)`. TRUE
  iff a and b are equal, treating NULL as a value equal to itself.

### `IS NOT DISTINCT FROM`: the second notion of equality

The naming is awkward but standard. "Distinct" here is set-theoretic:
two values are *distinct* if they go in different equivalence classes
for grouping purposes. SQL's set operations dedupe NULLs together —
two NULLs are *not distinct* from each other.

Truth table for `x IS NOT DISTINCT FROM y`:

| x | y | `x = y` (3VL) | `x IS NOT DISTINCT FROM y` (2VL) |
|---|---|---|---|
| 1 | 1 | TRUE | TRUE |
| 1 | 2 | FALSE | FALSE |
| 1 | NULL | NULL | FALSE |
| NULL | NULL | NULL | **TRUE** |

`isNotDistinctFrom` is the 2VL counterpart of `equals`. It's the
operator that aligns with the notion of equality used by `union`,
`difference`, `project` (under set semantics), and any future
`groupBy`. If you find yourself reasoning about whether NULLs are
"the same" for set purposes, `isNotDistinctFrom` is what you want.

### When to reach for `isDistinctFrom`

The most common practical use is **change detection**:

```ts
// "did this column change?"
isDistinctFrom(newRow.country, oldRow.country)
// TRUE if values differ.
// TRUE if one is NULL and the other isn't.
// TRUE if it became NULL or stopped being NULL.
// FALSE if both NULL (no change) or both same non-NULL.
```

If you wrote this with `not(equals(...))` instead, NULL on either
side would silently make the result NULL, and your "did it change"
check would miss real changes. This is a classic bug source in audit
logs, sync code, and ETL.

Other uses: NULL-tolerant joins (when you really do want NULL-NULL
matches), comparing optional fields without coalescing, predicates
inside `not(...)` where you don't want NULL to leak.

### When to reach for `isNotDistinctFrom`

When you want predicate equality that **agrees with the set-operation
notion**. If your code uses `union` or `difference` and also
filters by equality on the same column, using `isNotDistinctFrom` for
the filter keeps the two notions aligned. NULLs that survived a
`union` will also survive an `isNotDistinctFrom` filter against
NULL.

## The two notions of equality, side by side

SQL gives you two notions of equality. They disagree on NULL:

| Operator family | NULL = NULL is... | Used by |
|---|---|---|
| `equals` (`=`) | NULL (3VL) | predicates with `=` |
| `isNotDistinctFrom` (`IS NOT DISTINCT FROM`) | TRUE (2VL) | NULL-aware predicates, also matches what set ops use |
| `union`, `difference`, `distinct`, `groupBy` | TRUE (2VL, implicitly) | set operations |

A practical implication: a value can survive a `union` (because the
NULL was deduplicated against another NULL) but fail a subsequent
`equals(col, sameValue)` filter (because `equals` won't match NULL
against NULL). The two operators disagree on what counts as
"the same."

In rhubarb, the user's choice is between `equals` (3VL) and
`isNotDistinctFrom` (2VL). For set operations, there's no choice —
SQL only offers one notion of equality there.

## The cliff, demonstrated

These all use the standard fixture (Alice/AU, Bob/US, Carol/AU,
Dan/NULL, Eve/NULL).

```ts
restrict(users, u => equals(u.country, 'AU'))
// → Alice, Carol. Dan and Eve excluded — NULL = 'AU' is NULL.

restrict(users, u => not(equals(u.country, 'AU')))
// → Bob. Dan and Eve also excluded — NOT NULL is NULL.
// Most users expect Dan and Eve here.

restrict(users, u =>
  or(equals(u.country, 'AU'), isNull(u.country)))
// → Alice, Carol, Dan, Eve. Explicit handling.

restrict(users, u =>
  isNotDistinctFrom(u.country, literal<string | null>(null)))
// → Dan, Eve. NULL matches NULL under 2VL equality.

restrict(users, u =>
  isDistinctFrom(u.country, literal('AU')))
// → Bob, Dan, Eve. NULL counts as "different from AU."
// `not(equals(u.country, 'AU'))` would silently exclude Dan and Eve.
```

The pattern: anywhere `not` wraps a 3VL comparison, NULL rows
disappear silently. `isDistinctFrom` and `isNotDistinctFrom` are the
fix.

## Why we don't auto-narrow row types

A separate question that comes up: if `restrict` filters out rows
where `country IS NULL`, should the result type narrow `country` from
`string | null` to `string`?

We chose not to. The narrowing would only be sound for a limited set
of predicate shapes (and only when we get the type-level pattern
matching exactly right), it's invisible inside a single `restrict`
(only useful in subsequent operations), and it would fight the same
"don't paper over SQL semantics" stance that drove the 3VL decision.

If row narrowing ever becomes wanted, the cleanest path is an
explicit `assumeNotNull(relation, 'column')` operator — a deliberate
user assertion, not a type-system inference. Not in M8; revisit if
real demand emerges.

## Open cliffs left for later milestones

NULL re-enters the conversation in every future milestone:

- **Aggregation**: `COUNT(col)` skips NULLs; `COUNT(*)` doesn't.
  `SUM`, `AVG`, etc. ignore NULLs. `GROUP BY` treats NULLs as equal
  (same notion as set ops).
- **Outer joins**: introduce NULLs into columns declared NOT NULL on
  the unmatched side. The row type system has to reckon with this —
  every column on the outer side becomes effectively nullable.
- **Subqueries**: `x IN (1, NULL)` is NULL when x doesn't match (3VL
  again, with a twist).
- **`coalesce`** (if added): a NULL-handling builder for non-boolean
  expressions.

Each will get its own treatment when the milestone arrives. The M8
foundation — pragmatic types, explicit operators for the two notions
of equality, documentation over enforcement — is the working stance
to extend.
