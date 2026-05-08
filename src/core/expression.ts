// The Expression algebraic data type. Predicates and other scalar
// expressions are first-class data: a tree of ColumnRef, Literal, and
// Call nodes built up by the builder functions in `./builders.ts`.
//
// The TValue type parameter is a phantom that carries the result type
// of an expression for inference purposes. It has no runtime meaning;
// at runtime we only know the shape of the tree.

import type { Relation } from './relation.js'

export type Expression<TValue = unknown> =
    | ColumnRef<TValue>
    | Literal<TValue>
    | Call<TValue>

// A reference to a named column of a Relation. The `source` field is
// the Relation node the column was drawn from; the SQL emitter uses
// this identity to resolve which alias the column should be qualified
// with at the point it appears in the emitted SQL.
export interface ColumnRef<TValue = unknown> {
    readonly kind: 'ColumnRef'
    readonly source: Relation
    readonly column: string
    readonly _t?: TValue
}

// A constant value. The emitter substitutes a placeholder ($N) into
// the SQL and pushes the value onto the parameter array.
export interface Literal<TValue = unknown> {
    readonly kind: 'Literal'
    readonly value: TValue
    readonly _t?: TValue
}

// A function or operator application. `op` is a string tag dispatched
// on by the expression emitter (eq, gt, and, or, ...).
export interface Call<TValue = unknown> {
    readonly kind: 'Call'
    readonly op: string
    readonly args: ReadonlyArray<Expression>
    readonly _t?: TValue
}
