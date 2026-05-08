// The Expression algebraic data type. Predicates and other scalar
// expressions are first-class data: a tree of ColumnRef, Literal, and
// Call nodes built up by the builder functions in `./builders.ts`.
//
// The ValueType type parameter is a phantom that carries the result
// type of an expression for inference purposes. It has no runtime
// meaning; at runtime we only know the shape of the tree.

import type { Relation } from './relation.js'

export type Expression<ValueType = unknown> =
    | ColumnRef<ValueType>
    | Literal<ValueType>
    | Call<ValueType>

// A reference to a named column of a Relation. The `source` field is
// the Relation node the column was drawn from; the SQL emitter uses
// this identity to resolve which alias the column should be qualified
// with at the point it appears in the emitted SQL.
export interface ColumnRef<ValueType = unknown> {
    readonly kind: 'ColumnRef'
    readonly source: Relation
    readonly column: string
    readonly _valueType?: ValueType
}

// A constant value. The emitter substitutes a placeholder ($N) into
// the SQL and pushes the value onto the parameter array.
export interface Literal<ValueType = unknown> {
    readonly kind: 'Literal'
    readonly value: ValueType
    readonly _valueType?: ValueType
}

// A function or operator application. `operator` is a string tag
// dispatched on by the expression emitter (eq, gt, and, or, ...).
export interface Call<ValueType = unknown> {
    readonly kind: 'Call'
    readonly operator: string
    readonly operands: ReadonlyArray<Expression>
    readonly _valueType?: ValueType
}
