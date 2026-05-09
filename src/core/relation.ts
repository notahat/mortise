// The Relation algebraic data type. A Relation describes a query
// expression as a tree of operator nodes; the SQL emitter walks this
// tree to produce SQL. The RowType type parameter is a phantom that
// carries the row shape through the API for type inference; it has
// no runtime existence.
//
// Join is not a relation variant of its own — we synthesise it as
// a Restrict over a Product (see src/core/operators.ts).

import type { Expression } from "./expression.js"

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
export interface TableRelation<RowType extends Row = AnyRow> {
  readonly kind: "Table"
  readonly name: string
  readonly columns: ReadonlyArray<keyof RowType & string>
  readonly _rowType?: RowType
}

// A Restrict relation filters its source to rows that satisfy the
// boolean predicate. The published column set is unchanged from the
// source, so we carry the same column list — it lets the SQL emitter
// and the column proxy work uniformly over any Relation node.
export interface RestrictRelation<RowType extends Row = AnyRow> {
  readonly kind: "Restrict"
  readonly source: Relation<RowType>
  readonly predicate: Expression<boolean>
  readonly columns: ReadonlyArray<keyof RowType & string>
  readonly _rowType?: RowType
}

// A Project relation narrows its source to a chosen subset of
// columns. The source's row type is wider than this relation's, so
// we store source as the unparameterised Relation rather than
// pinning it to RowType.
export interface ProjectRelation<RowType extends Row = AnyRow> {
  readonly kind: "Project"
  readonly source: Relation
  readonly columns: ReadonlyArray<keyof RowType & string>
  readonly _rowType?: RowType
}

// A Rename relation reshapes its source's column list by replacing
// one column name with another. `fromKey` and `toKey` carry the
// rename at runtime so the emitter can produce `... AS new_name`;
// `columns` is the post-rename list.
export interface RenameRelation<RowType extends Row = AnyRow> {
  readonly kind: "Rename"
  readonly source: Relation
  readonly fromKey: string
  readonly toKey: string
  readonly columns: ReadonlyArray<keyof RowType & string>
  readonly _rowType?: RowType
}

// A Product relation is the cartesian product of its two children:
// every row in `left` paired with every row in `right`. The combined
// row type is `LeftRow & RightRow`; the runtime representation
// stores the children as opaque Relations because their row types
// are wider than (or distinct from) this relation's.
export interface ProductRelation<RowType extends Row = AnyRow> {
  readonly kind: "Product"
  readonly left: Relation
  readonly right: Relation
  readonly columns: ReadonlyArray<keyof RowType & string>
  readonly _rowType?: RowType
}

// A Union relation combines rows from `left` and `right`. RA
// requires both sides to have the same attribute set — we enforce
// that as a runtime precondition; the type system also pins both
// sides to the same RowType. The published column order follows
// `left`; the emitter canonicalises `right` to match.
export interface UnionRelation<RowType extends Row = AnyRow> {
  readonly kind: "Union"
  readonly left: Relation<RowType>
  readonly right: Relation<RowType>
  readonly columns: ReadonlyArray<keyof RowType & string>
  readonly _rowType?: RowType
}

// A Difference relation contains the rows of `left` that are not
// in `right`. Same shape preconditions as Union: both sides have
// the same attribute set, runtime-enforced.
export interface DifferenceRelation<RowType extends Row = AnyRow> {
  readonly kind: "Difference"
  readonly left: Relation<RowType>
  readonly right: Relation<RowType>
  readonly columns: ReadonlyArray<keyof RowType & string>
  readonly _rowType?: RowType
}

// A Divide relation answers "for each X, is (X, Y) present for every
// Y in the divisor?" The divisor's columns must be a strict subset of
// the dividend's; the result's columns are the dividend's minus the
// divisor's. We hold both children at the unparameterised Relation
// type because their row types are wider than this relation's; the
// emitter walks the column lists at emit time.
export interface DivideRelation<RowType extends Row = AnyRow> {
  readonly kind: "Divide"
  readonly dividend: Relation
  readonly divisor: Relation
  readonly columns: ReadonlyArray<keyof RowType & string>
  readonly matchColumns: ReadonlyArray<string>
  readonly _rowType?: RowType
}

export type Relation<RowType extends Row = AnyRow> =
  | TableRelation<RowType>
  | RestrictRelation<RowType>
  | ProjectRelation<RowType>
  | RenameRelation<RowType>
  | ProductRelation<RowType>
  | UnionRelation<RowType>
  | DifferenceRelation<RowType>
  | DivideRelation<RowType>
