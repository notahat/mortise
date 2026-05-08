// The Relation algebraic data type. A Relation describes a query
// expression as a tree of operator nodes; the SQL emitter walks this
// tree to produce SQL. The TRow type parameter is a phantom that
// carries the row shape through the API for type inference; it has no
// runtime existence.
//
// Out of scope until later milestones: Project, Rename, Union,
// Difference, Product, and Join.

import type { Expression } from './expression.js'

// The constraint placed on row-shape generics throughout the API.
// We use `object` rather than the stricter `Record<string, unknown>`
// so user-declared `interface` row types (which lack an implicit
// string index signature) are accepted alongside `type` aliases.
// Conceptually a row is any object shape; concrete row types are
// supplied by the caller (or, later, by codegen).
export type Row = object

// The default for row-shape generics on Relation and friends. Using
// `any` in the value position is intentional: it makes
// `keyof AnyRow & string` resolve to `string` (rather than `never`,
// as it would for the bare `object`), so a `Relation<SpecificRow>`
// remains assignable to the unparameterised `Relation` for internal
// traversals like the SQL emitter's alias map.
type AnyRow = Record<string, any>

// A Table relation refers to a base table by name. The columns array
// is carried at runtime so the emitter can produce explicit column
// lists rather than `SELECT *`, which keeps the wire result aligned
// with the row type the user declared.
export interface TableRel<TRow extends Row = AnyRow> {
    readonly kind: 'Table'
    readonly name: string
    readonly columns: ReadonlyArray<keyof TRow & string>
    readonly _row?: TRow
}

// A Restrict relation filters its source to rows that satisfy the
// boolean predicate. The published column set is unchanged from the
// source, so we carry the same column list — it lets the SQL emitter
// and the column proxy work uniformly over any Relation node.
export interface RestrictRel<TRow extends Row = AnyRow> {
    readonly kind: 'Restrict'
    readonly source: Relation<TRow>
    readonly predicate: Expression<boolean>
    readonly columns: ReadonlyArray<keyof TRow & string>
    readonly _row?: TRow
}

export type Relation<TRow extends Row = AnyRow> =
    | TableRel<TRow>
    | RestrictRel<TRow>
