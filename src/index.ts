// Public API barrel for mortise.

export type { Call, ColumnRef, Expression, Literal } from "./core/expression.js"
export type {
  DifferenceRelation,
  DivideRelation,
  ProductRelation,
  ProjectRelation,
  Relation,
  RenameRelation,
  RestrictRelation,
  Row,
  TableRelation,
  UnionRelation,
} from "./core/relation.js"
export type { RowProxy } from "./core/column-proxy.js"
export type { Operand } from "./core/builders.js"

export {
  difference,
  divide,
  join,
  product,
  project,
  rename,
  restrict,
  table,
  union,
} from "./core/operators.js"
export {
  and,
  equals,
  greaterThan,
  isDistinctFrom,
  isNotDistinctFrom,
  isNotNull,
  isNull,
  literal,
  not,
  or,
} from "./core/builders.js"

export type { EmitResult, Semantics, ToSqlOptions } from "./sql/emit.js"
export { toSql } from "./sql/emit.js"

export { execute } from "./runtime/execute.js"

export { pipe } from "./pipe.js"
