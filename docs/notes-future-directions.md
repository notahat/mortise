# Future directions — two open questions

Two things to think about before deciding what to work on next:

1. Can we make the emitted SQL more readable, especially by collapsing the
   nested subselects?
2. Is this potentially a useful practical query builder? What can SQL do
   that we can't, and how hard would those gaps be to close?

These are notes, not a plan. The point is to figure out which directions
are worth turning into one.

---

## 1. Better SQL output

### The status quo

Every operator currently wraps its child in a subselect. So
`project(restrict(users, ...), 'id', 'name')` becomes roughly:

```sql
SELECT DISTINCT "a3"."id", "a3"."name"
FROM (
  SELECT * FROM (
    SELECT "a1"."id", "a1"."name", "a1"."age", "a1"."country"
    FROM "users" AS "a1"
  ) AS "a2"
  WHERE ("a2"."age" > $1)
) AS "a3"
```

The Postgres planner mostly flattens this away — the executed plan for
that query is a single sequential scan with a filter. So the cost of
ugly SQL is **readability**, not performance. But readability matters a
lot for our learning goal: `toSql` is meant to be a teaching surface.

### Why every node currently wraps

Two reasons baked into the current design:

1. **Uniformity**: every operator has the same shape (`(<child>) AS aN`),
   so the alias-map plumbing is one helper (`republish`) and the per-node
   emitter is short.
2. **ColumnRef resolution**: `ColumnRef` carries a pointer to the
   `Relation` node it came from. The alias map is keyed on that node, so
   every wrap creates a fresh alias under which all in-scope columns
   resolve. Skipping the wrap means rewriting how column references find
   their home.

### Where collapsing is safe

The cases where a wrap adds nothing:

- **`Restrict` over `Table`** → `SELECT cols FROM tbl WHERE ...`. No
  inner alias needed; the table's own alias is fine.
- **`Project` over `Table`** → `SELECT [DISTINCT] cols FROM tbl`. Same.
- **`Project` over `Restrict`** → fold the projection into the restrict
  shell: `SELECT [DISTINCT] cols FROM tbl WHERE ...`.
- **`Restrict` over `Restrict`** → fold the predicates with `AND`.
- **`Project` over `Project`** → keep the outer column list, drop the
  inner one (the outer must be a subset).
- **`Rename` over almost anything** → reselect with `col AS new_name`
  pushed into the wrapping select. (Rename is in some ways the easiest:
  it's just an alias rewrite.)

`Product` / `Union` / `Difference` are harder to collapse usefully —
they genuinely need their two children to be addressable. `CROSS JOIN`
already inlines naturally without an outer wrap; the current outer wrap
on `Product` is a uniformity tax we could probably drop.

### Two ways to do it

**Option A: a normalisation pass on the Relation tree before emit.**
Walk the tree once, fuse adjacent compatible nodes (`project ∘ restrict`,
`restrict ∘ restrict`, etc.) into a small set of "compound" intermediate
nodes that the emitter knows how to spit out flat. This keeps the
emitter simple and makes the optimisation testable as a tree-to-tree
transformation. The cost is a new intermediate ADT, plus rewriting
`ColumnRef.source` pointers as we fuse — which is the *real* work,
because column refs are tied to identity.

**Option B: a smarter emitter that peeks at the child's kind.**
`emitRestrict` checks if its child is `Table` and emits the flat form
directly; `emitProject` checks if its child is `Restrict` over `Table`
and folds the three together. No tree rewriting, no new ADT — but the
emitter's case-coverage doubles for every fusion, and you end up
hand-coding all 2-deep and 3-deep combinations. It scales badly.

**A is the right shape**, but it's the bigger change. The column-ref
rewriting is the load-bearing piece — without it we can't fuse anything
that has predicates or projections referencing the inner node.

### A middle path: republishing identity

There's a third option that's cheaper than A and cleaner than B: keep
the tree as-is, but in the emitter, when a wrap would add nothing, skip
the `nextAlias` call and re-publish the wrapping relation under the
*child's* existing alias. This means `republish` would map the wrapping
node onto the child's alias instead of a new one, and the SQL stays
flat. Works for `Restrict`/`Project`/`Rename` over `Table` immediately.
For deeper fusion (project-over-restrict, restrict-over-restrict) you
still need to peek at the child's kind, so it's still option B at heart
— but with less SQL noise per case.

### Recommendation

If we want to do this properly, it's a real piece of work, and the
shape of the work is "introduce a normalisation pass and rewrite
ColumnRef pointers as we fuse." That's interesting in its own right —
it's the first time we'd do anything that resembles a real query
optimiser, and the structure (algebraic rewriting on a tree) is
exactly the sort of thing that's fun to build.

If we just want the SQL less noisy for demo purposes, the
republish-onto-child trick gets us 80% of the readability win for
~30 lines of code. Worth doing soon either way.

The right milestone scope is probably:

1. **First**: republish-onto-child for `Restrict`/`Project`/`Rename`
   over `Table`. Small change, big readability win, no new concepts.
2. **Then**: a proper normalisation pass that fuses adjacent
   `Restrict`/`Project`/`Rename` chains. Introduces the rewriting
   machinery we'd want for any future optimiser-style work.
3. **Later, maybe**: drop the `Product` outer wrap.

---

## 2. Practical viability as a query builder

### What we have now

- Codd's six (restrict, project, rename, union, difference, product) +
  join as derived
- Read-only
- `toSql` for inspection, `execute` for running
- A handful of expression builders: `literal`, `equals`, `greaterThan`,
  `and`
- Codegen from a live schema
- Set vs bag semantics flag
- `pipe` for top-to-bottom composition

That's enough to express **any single-statement read query that doesn't
need aggregation, ordering, NULLs, subqueries, or window functions**.
Which, honestly, rules out most queries people actually write.

### What's missing, roughly ranked by how often it bites

**Frequently:**

- More expression builders. We have `equals`, `greaterThan`, `and`. We
  need `lessThan`, `notEquals`, `greaterThanOrEqual`,
  `lessThanOrEqual`, `or`, `not`, `like`, `in`, `between`, plus
  arithmetic (`+`, `-`, `*`, `/`) and string concatenation. None of
  these are conceptually hard — each is a new builder + a case in
  `emitCall`. It's volume work, not design work.
- **Ordering and limit.** Strictly not RA — relations are unordered
  sets, ordering is a presentation concern — but no real query builder
  is useful without `ORDER BY` and `LIMIT`. Adding them as an "output
  shaping" layer that wraps a `Relation` (rather than as relation
  variants) keeps the algebra clean.
- **Aggregation and `GROUP BY`.** RA has well-known aggregation
  extensions (the "γ" operator). The mapping to SQL is direct. This is
  a real chunk of work but it's algebraic work, which is on-mission for
  the project.
- **NULL handling and three-valued logic.** Already on the roadmap as
  M8. Type-level forbid `null` in `equals`/`greaterThan`; require
  `isNull`/`isNotNull`. Conceptually meaty (RA uses 2VL, SQL uses 3VL),
  which is exactly why it's interesting.
- **Outer joins.** Left/right/full. RA has outer-join extensions; the
  emit is mechanical. Probably the most-requested practical feature
  not on the roadmap.
- **DISTINCT control on individual operators**, beyond the whole-query
  set/bag flag. Sometimes you want one project to dedupe and another
  not to.

**Sometimes:**

- **Subqueries.** Scalar subqueries (`WHERE x = (SELECT ...)`) and
  `IN`/`EXISTS`/`NOT EXISTS` predicates. These need expressions to be
  able to embed relations, which is a real type-system change but not
  a deep one.
- **Common table expressions (`WITH`).** Mostly a presentation layer —
  if a relation is referenced more than once we could lift it to a
  CTE. (Currently we'd inline it twice.)
- **Schema qualification, custom Postgres types** (`numeric`, `uuid`,
  `jsonb`, arrays, ranges, enums).

**Rarely, but ouch when needed:**

- **Window functions.** No clean RA counterpart; SQL-specific. Would
  need a whole new node kind that doesn't pretend to be relational.
- **Recursive CTEs.** Same.
- **`LATERAL`.** Same.
- **`DISTINCT ON`.** Postgres-specific.
- **JSON / JSONB operators**, geometric types, full-text search.

**Not even on the table:**

- Writes (INSERT, UPDATE, DELETE, UPSERT, RETURNING). These could
  follow the same Relation-tree pattern — a "Statement" ADT alongside
  Relation. Conceptually clean. Just a lot of work.
- Transactions, savepoints. These belong to the imperative shell, not
  the algebra.
- Prepared statements, query caching, telemetry.

### Where this approach wins, where it loses

**Wins:**

- **Composability.** `pipe` + Relation-as-data means you can build
  query fragments and reuse them. Most query builders are
  string-templating libraries with type sugar; this one is actually
  algebraic.
- **SQL inspection.** First-class `toSql` is rare and useful.
- **Set semantics by default.** A debatable choice, but it makes the
  semantics explicit, which most query builders don't.
- **Type inference on operators.** With the M7 work we sketched but
  haven't done, `project`/`rename`/`join` would carry precise row
  types end-to-end.

**Loses:**

- **Surface area.** SQL has *enormous* surface area. Every new feature
  is a new ADT variant + emit case + builder. The cost is roughly
  linear in features, but the feature list is huge. Kysely, Drizzle,
  and Prisma each have 5–10 years of feature-chasing behind them.
- **Window functions and friends.** Anything genuinely non-relational
  fights the whole design. We'd be bolting on escape hatches.
- **Performance ceilings.** Even with a normaliser, we'd never beat
  hand-written SQL on the trickier queries — and most teams
  occasionally need to.

### What it would take to be "useful for real work"

The minimum I'd want before reaching for this on a real project:

1. Full comparison + logical builder set (a day's work).
2. Ordering and limit (a small new abstraction layer).
3. Aggregation and `GROUP BY` (a real piece of design + implementation).
4. NULL / 3VL (M8 — already planned).
5. Outer joins.
6. Subqueries (scalar + EXISTS).
7. The type-tightening from M7.

That's maybe 4–6 milestones of work, and at the end of it you have
something that handles maybe 70% of practical read queries. The
remaining 30% (windows, lateral, CTEs, JSON) is where you'd hit walls
and need an escape hatch — probably a `raw(sql, params)` Relation node
that lets you drop into hand-written SQL when the algebra runs out.

### Honest assessment

**As a learning project**: the foundation is sound, and most of the
remaining "missing" features are in-scope for the algebra (aggregation,
outer joins, NULL handling, subqueries are all studied RA topics). M8
and M9 are exactly the right cliffs to walk up to.

**As a serious query builder**: probably not, unless you specifically
want the algebraic style and are willing to live with `raw()` for the
30%. The competing libraries have a lot of momentum and a lot of
features. But the niche of "I want set-theoretic, composable queries
with first-class `toSql`" is real and underserved — there's nothing
quite like this in the TS ecosystem. So if it ever felt like the right
hobby project to push to v1, the audience exists.

The most practical near-term move is probably **not** to chase the
query-builder market — it's to lean into the learning angle, finish
M8 and M9, and write up the journey. The cliffs are the point.
