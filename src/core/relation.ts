// The Relation algebraic data type. A Relation describes a query
// expression as a tree of operator nodes; the SQL emitter walks this
// tree to produce SQL. The TRow type parameter is a phantom that
// carries the row shape through the API for type inference; it has no
// runtime existence.
//
// Out of scope for M1: every variant other than Table. Restrict,
// Project, Rename, Union, Difference, Product, and Join will be added
// to this union in subsequent milestones.

// The constraint placed on row-shape generics throughout the API.
// We use `object` rather than the stricter `Record<string, unknown>`
// so user-declared `interface` row types (which lack an implicit
// string index signature) are accepted alongside `type` aliases.
// Conceptually a row is any object shape; concrete row types are
// supplied by the caller (or, later, by codegen).
export type Row = object

// A Table relation refers to a base table by name. The columns array
// is carried at runtime so the emitter can produce explicit column
// lists rather than `SELECT *`, which keeps the wire result aligned
// with the row type the user declared.
export interface TableRel<TRow extends Row = Row> {
  readonly kind: 'Table'
  readonly name: string
  readonly columns: ReadonlyArray<keyof TRow & string>
  readonly _row?: TRow
}

export type Relation<TRow extends Row = Row> = TableRel<TRow>
