// Expression builders. Each builder is a small pure function that
// constructs an Expression-tree node. Operands may be other
// expressions (e.g. column refs from the proxy) or raw JS values;
// the latter are auto-wrapped in Literal nodes via `lift`.
//
// For M2 we expose the minimum needed to filter rows: lit, eq, gt,
// and. Other operators (lt, neq, or, not, isNull, ...) come in
// later milestones.

import type { Expression } from './expression.js'

// Either an existing Expression or a raw JS value to be lifted into
// a Literal. The builders accept both spellings so `gt(u.age, 18)`
// reads naturally.
export type Operand<TValue> = Expression<TValue> | TValue

// Wrap a JS value in a Literal expression node. Existing Expression
// values are returned unchanged.
export function lit<TValue>(value: TValue): Expression<TValue> {
    return { kind: 'Literal', value }
}

// Lift a raw value to a Literal if necessary. Used internally by the
// other builders so they accept either spelling for an operand.
function lift<TValue>(operand: Operand<TValue>): Expression<TValue> {
    if (isExpression(operand)) {
        return operand
    }
    return lit(operand)
}

// Type-guard distinguishing existing Expression nodes from raw JS
// values. We rely on the `kind` discriminator: any object with one
// of our three kind tags is treated as an Expression.
function isExpression(value: unknown): value is Expression {
    if (typeof value !== 'object' || value === null) return false
    const kind = (value as { kind?: unknown }).kind
    return kind === 'ColumnRef' || kind === 'Literal' || kind === 'Call'
}

// Equality. Symmetric: both sides must have the same value type.
export function eq<TValue>(
    left: Operand<TValue>,
    right: Operand<TValue>,
): Expression<boolean> {
    return { kind: 'Call', op: 'eq', args: [lift(left), lift(right)] }
}

// Greater-than on numbers. We restrict to numbers for now; string
// and date comparisons can be added when needed.
export function gt(
    left: Operand<number>,
    right: Operand<number>,
): Expression<boolean> {
    return { kind: 'Call', op: 'gt', args: [lift(left), lift(right)] }
}

// Logical AND of any number of boolean expressions. The emitter
// joins the arguments with ` AND `; an empty `and()` would be
// nonsensical, so the type system requires at least one argument is
// a job for a future milestone if it matters.
export function and(
    ...args: ReadonlyArray<Expression<boolean>>
): Expression<boolean> {
    return { kind: 'Call', op: 'and', args }
}
