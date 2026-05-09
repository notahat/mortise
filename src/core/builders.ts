// Expression builders. Each builder is a small pure function that
// constructs an Expression-tree node. Operands may be other
// expressions (e.g. column refs from the proxy) or raw JS values;
// the latter are auto-wrapped in Literal nodes via `lift`.
//
// For M2 we expose the minimum needed to filter rows: literal,
// equals, greaterThan, and. Other operators (lessThan, notEquals,
// or, not, isNull, ...) come in later milestones.

import type { Expression } from "./expression.js"

// Either an existing Expression or a raw JS value to be lifted into
// a Literal. The builders accept both spellings so `greaterThan(row.age,
// 18)` reads naturally.
//
// The raw-value spelling rejects `null` and `undefined` via
// `NonNullable`. Writing `equals(col, null)` is almost always a bug —
// it emits `col = NULL`, which under SQL's three-valued logic is
// always NULL (never TRUE), so no rows ever match. The user nearly
// always meant `isNull(col)`, and the type system pushes them there.
// Nullable Expression operands (e.g. a column reference to a NULLable
// column) remain allowed; only the raw-value spelling is restricted.
export type Operand<ValueType> =
  | Expression<ValueType>
  | NonNullable<ValueType>

// Wrap a JS value in a Literal expression node. Existing Expression
// values are returned unchanged.
export function literal<ValueType>(value: ValueType): Expression<ValueType> {
  return { kind: "Literal", value }
}

// Lift a raw value to a Literal if necessary. Used internally by the
// other builders so they accept either spelling for an operand.
function lift<ValueType>(operand: Operand<ValueType>): Expression<ValueType> {
  if (isExpression(operand)) {
    return operand
  }
  return literal(operand)
}

// Type-guard distinguishing existing Expression nodes from raw JS
// values. We rely on the `kind` discriminator: any object with one
// of our three kind tags is treated as an Expression.
function isExpression(value: unknown): value is Expression {
  if (typeof value !== "object" || value === null) return false
  const kind = (value as { kind?: unknown }).kind
  return kind === "ColumnRef" || kind === "Literal" || kind === "Call"
}

// Equality. Symmetric: both sides must have the same value type.
export function equals<ValueType>(
  left: Operand<ValueType>,
  right: Operand<ValueType>,
): Expression<boolean> {
  return {
    kind: "Call",
    operator: "equals",
    operands: [lift(left), lift(right)],
  }
}

// Greater-than on numbers. We restrict to numbers for now; string
// and date comparisons can be added when needed.
export function greaterThan(
  left: Operand<number>,
  right: Operand<number>,
): Expression<boolean> {
  return {
    kind: "Call",
    operator: "greaterThan",
    operands: [lift(left), lift(right)],
  }
}

// Logical AND of any number of boolean expressions. The emitter
// joins the operands with ` AND `; an empty `and()` would be
// nonsensical, so requiring at least one operand at the type level
// is a job for a future milestone if it matters.
export function and(
  ...operands: ReadonlyArray<Expression<boolean>>
): Expression<boolean> {
  return { kind: "Call", operator: "and", operands }
}

// Logical OR of any number of boolean expressions. Same shape as
// `and`. Note that under SQL's three-valued logic, `or` is NULL-aware
// in surprising ways: `TRUE OR NULL` is TRUE, but `FALSE OR NULL` is
// NULL. See docs/notes-null-and-three-valued-logic.md.
export function or(
  ...operands: ReadonlyArray<Expression<boolean>>
): Expression<boolean> {
  return { kind: "Call", operator: "or", operands }
}

// Logical NOT. Note that `not(NULL)` is NULL, not TRUE — three-valued
// logic again. So `not(equals(nullable, value))` excludes NULL rows
// silently, which is rarely what the user wants. Reach for
// `isDistinctFrom` when NULL-tolerant inequality is needed.
export function not(operand: Expression<boolean>): Expression<boolean> {
  return { kind: "Call", operator: "not", operands: [operand] }
}

// Tests whether a nullable expression is NULL. The argument type
// requires `null` to be part of the expression's value type — calling
// `isNull` on a NOT NULL column is dead code (the answer is always
// false) and gets rejected at compile time. The tuple wrapping
// `[null] extends [ValueType]` blocks distributive conditional
// behaviour so the check is "is null assignable to the whole union"
// rather than per-member.
export function isNull<ValueType>(
  expression: [null] extends [ValueType] ? Expression<ValueType> : never,
): Expression<boolean> {
  return { kind: "Call", operator: "isNull", operands: [expression] }
}

// Tests whether a nullable expression is non-NULL. Same strict typing
// as `isNull` — only nullable expressions are accepted.
export function isNotNull<ValueType>(
  expression: [null] extends [ValueType] ? Expression<ValueType> : never,
): Expression<boolean> {
  return { kind: "Call", operator: "isNotNull", operands: [expression] }
}

// 2-valued-logic inequality. Treats NULL as a value equal to itself,
// so `isDistinctFrom(NULL, NULL)` is FALSE and `isDistinctFrom(NULL,
// 1)` is TRUE. Useful for change detection and other predicates where
// NULL on one side shouldn't silently make the result NULL. The raw
// `null` literal is still blocked by `Operand`'s NonNullable constraint;
// pass `literal<T | null>(null)` to compare against an explicit NULL.
export function isDistinctFrom<ValueType>(
  left: Operand<ValueType>,
  right: Operand<ValueType>,
): Expression<boolean> {
  return {
    kind: "Call",
    operator: "isDistinctFrom",
    operands: [lift(left), lift(right)],
  }
}

// 2-valued-logic equality. Treats NULL as a value equal to itself.
// Aligns with the notion of equality used by SQL's set operations
// (UNION, EXCEPT, DISTINCT) — two NULLs are equal, in contrast with
// `equals`'s 3VL behaviour where NULL = NULL is NULL.
export function isNotDistinctFrom<ValueType>(
  left: Operand<ValueType>,
  right: Operand<ValueType>,
): Expression<boolean> {
  return {
    kind: "Call",
    operator: "isNotDistinctFrom",
    operands: [lift(left), lift(right)],
  }
}
