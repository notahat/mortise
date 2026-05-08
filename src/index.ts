// Public API barrel for rhubarb.

export type {
    Call,
    ColumnRef,
    Expression,
    Literal,
} from './core/expression.js'
export type {
    ProductRelation,
    ProjectRelation,
    Relation,
    RenameRelation,
    RestrictRelation,
    Row,
    TableRelation,
} from './core/relation.js'
export type { RowProxy } from './core/column-proxy.js'
export type { Operand } from './core/builders.js'

export {
    join,
    product,
    project,
    rename,
    restrict,
    table,
} from './core/operators.js'
export { and, equals, greaterThan, literal } from './core/builders.js'

export type { EmitResult, Semantics, ToSqlOptions } from './sql/emit.js'
export { toSql } from './sql/emit.js'

export { execute } from './runtime/execute.js'
