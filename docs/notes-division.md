# Notes — Division (the cliff)

What relational division is, why it's hard to translate to SQL, and
the choices mortise makes when implementing it.

## The cliff in two minutes

Division (÷) is one of Codd's classical operators (sometimes counted
among the original six, sometimes derived from the others). It
answers questions of the form: *"find all X such that for every Y in
S, the pair (X, Y) appears in R."*

It expresses **universal quantification** over a finite set. SQL has
no `FORALL` keyword. SQL natively offers existential quantification
(`EXISTS`, `IN`) and you have to encode "for all" as "not exists
not." Division is the operator where this asymmetry shows up most
visibly.

## The classic example

Two relations:

```
Enrollments(student, course):       Required(course):
  Alice  | algebra                    algebra
  Alice  | calculus                   calculus
  Alice  | logic
  Bob    | algebra
  Bob    | calculus
  Carol  | algebra
  Carol  | logic
```

`Enrollments ÷ Required` asks: *which students are enrolled in every
required course?*

- **Alice** — yes (algebra ✓, calculus ✓; the extra `logic` is fine).
- **Bob** — yes (algebra ✓, calculus ✓).
- **Carol** — no (missing calculus).

Result: `{ Alice, Bob }`.

## Formal definition

If R has attributes (A, B) and S has attributes (B), then R ÷ S has
attributes (A) and contains exactly those tuples `a` such that for
every `b` in S, the pair `(a, b)` is in R.

Why "division"? It's the formal inverse of cartesian product. If
T = R × S, then T ÷ S = R. Just like multiplication and division on
numbers.

Some textbooks list division among Codd's original primitives;
others derive it from project, difference, and product. Either way
it's part of the classical algebra.

## The three SQL expansions

None of them are obvious or pretty.

### 1. Double NOT EXISTS

```sql
SELECT DISTINCT student FROM Enrollments r
WHERE NOT EXISTS (
  SELECT 1 FROM Required s
  WHERE NOT EXISTS (
    SELECT 1 FROM Enrollments r2
    WHERE r2.student = r.student AND r2.course = s.course
  )
)
```

Reads as: *"students for whom there is no required course they're
missing."* Logically tight but a puzzle to read.

### 2. GROUP BY + HAVING COUNT

```sql
SELECT student
FROM Enrollments
WHERE course IN (SELECT course FROM Required)
GROUP BY student
HAVING COUNT(DISTINCT course) = (SELECT COUNT(*) FROM Required)
```

Reads as: *"students whose count of required-courses-they-take
equals the total required count."* Uses aggregation, which mortise
doesn't have.

### 3. Set difference (NOT EXISTS over EXCEPT)

```sql
SELECT DISTINCT student FROM Enrollments r
WHERE NOT EXISTS (
  SELECT course FROM Required
  EXCEPT
  SELECT course FROM Enrollments WHERE student = r.student
)
```

Reads as: *"students for whom (required courses) − (their
enrollments) is empty."*

This is the form mortise emits. Two reasons:

1. **It's the most readable of the three.** The intuition maps
   directly: "everything required, minus this student's stuff,
   should be empty."
2. **It reuses operators we already implement.** `EXCEPT` is what
   `difference` emits under set semantics (the default). The pattern
   feels like a natural extension of what's already there.

The hardcoded SQL is still an island — division is the only operator
that emits a NOT EXISTS or a correlated reference — but the *shape*
of the SQL is consistent with how mortise already thinks about set
operations.

## Edge cases

These are the places the three SQL forms can disagree, and where any
implementation has to make a choice.

### Empty divisor

Standard RA: `R ÷ ∅ = π_A(R)` (the entire A-projection of R). The
"for every b in S" condition is vacuously true when S is empty.

Under our SQL: an empty divisor makes the inner subquery empty, so
`EMPTY EXCEPT anything` is empty, so `NOT EXISTS (empty)` is TRUE
for every dividend row. The semantics fall out naturally; no
special-casing needed.

### NULLs in match columns

SQL set operations (`EXCEPT`, `UNION`, `DISTINCT`) treat NULL = NULL
as TRUE. So under our set-difference form, two NULL match values
will be considered equal — a NULL-course in `Enrollments` matches a
NULL-course in `Required`.

This actually aligns with RA's intent (NULL-as-value, the same
notion of equality used by set operations). But a user who only
knows `equals`'s 3VL might be surprised. See
`docs/notes-null-and-three-valued-logic.md` for the broader story
on the two notions of equality.

### Zero result columns

If divisor's columns equal dividend's columns (so the result has zero
attributes), the result is a "0-column relation" — either with 0 rows
(if not all rows match) or 1 empty row (if all do). This doesn't fit
our type system or any reasonable use case, so mortise rejects it at
construction time.

If you ever genuinely want this, you almost certainly want a
different question — probably "is R a superset of R × S's
A-projection," which is a boolean query, not a relation.

### Bag semantics

Division is fundamentally a set operation. The classical RA
definition uses set semantics; "bag division" isn't a standard
notion. Mortise always emits `DISTINCT` in the outer SELECT,
regardless of the global `semantics` flag. Trying to invent bag
division would invent semantics that don't exist in any textbook.

## Why this is *the* cliff

Every other operator in classical RA has a clear, idiomatic SQL
counterpart:

| RA | SQL |
|---|---|
| `restrict` | `WHERE` |
| `project` | `SELECT` (with optional `DISTINCT`) |
| `rename` | `AS` |
| `product` | `CROSS JOIN` |
| `union` | `UNION` |
| `difference` | `EXCEPT` |
| `join` (derived) | inner `JOIN` (or `restrict ∘ product`) |

Division has no such counterpart. It's the operator that exposes the
asymmetry between RA's "for all" expressiveness and SQL's
existential vocabulary, and it's the one that requires the SQL
emitter to do something genuinely creative — emit the dividend
twice, build a correlated reference by hand, wire up a subquery.

Mortise's whole purpose is to walk up to RA's cliffs and look at
them. Division is the highest cliff in the classical algebra. Having
it as a working operator (not just a doc) makes the cliff something
the user can stand on the edge of: "look, this operator that takes
two arguments compiles to *that* unholy pattern, and *that* is the
asymmetry between RA and SQL."

## Open paths from here

Once division ships, every other "missing" feature in mortise is
either:

1. **An additive extension we know how to do** — aggregation, outer
   joins, more comparison builders, ordering and limit. None
   require new conceptual machinery, just more code.
2. **Infrastructure that would unlock multiple things at once** —
   subquery support (would enable `EXISTS`, `IN`, scalar subqueries,
   and a more idiomatic division emit). The cost is high but the
   payoff covers many features.
3. **SQL-specific things RA doesn't have** — window functions, CTEs,
   lateral joins, JSON ops. These would need their own escape
   hatches; they don't fit the algebra.

Division is the last of the *classical* operators. Past M9, every
direction is either expansion (1), infrastructure (2), or escape
hatch (3). Worth recognising the milestone for what it is.
