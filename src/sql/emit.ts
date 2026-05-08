// SQL emission. Walks a Relation tree and produces a SQL string plus
// the parameter array to pass to the driver. The emitter is pure —
// no I/O, no driver dependency — so it can be exercised entirely in
// unit tests and surfaced to users for inspection.
//
// Strategy: every operator wraps its child in a subselect with a
// fresh alias `aN`. Column references are resolved at emit time:
// each Relation node, when emitted, publishes its rows under an
// alias; ColumnRef nodes carry a pointer to the Relation they were
// drawn from, and the emitter looks up the in-scope alias for that
// pointer when emitting the column.
//
// When a wrapping operator (e.g. Restrict) emits `(<child>) AS aN`,
// every relation that was published by the child is now reachable
// via aN — so we re-key the alias map to that aN before emitting any
// expressions in the wrapping scope.

import type {
    Call,
    ColumnRef,
    Expression,
    Literal,
} from '../core/expression.js'
import type {
    Relation,
    RestrictRelation,
    Row,
    TableRelation,
} from '../core/relation.js'

export interface EmitResult {
    readonly sql: string
    readonly params: ReadonlyArray<unknown>
}

// Threaded through the walk. The alias counter and the parameter
// array are mutable so that nested calls accumulate into a shared
// state — keeping the per-node return type small.
interface EmitContext {
    nextAliasNumber: number
    readonly params: unknown[]
}

// The result of emitting a single Relation node. `aliasMap` records
// every Relation whose columns are reachable from `sql` via `alias`,
// so a parent wrapping this fragment knows which sources are now
// re-published.
interface EmittedRelation {
    readonly sql: string
    readonly alias: string
    readonly aliasMap: ReadonlyMap<Relation, string>
}

// Compile a Relation expression to SQL. The result is the literal
// SQL text plus the ordered parameter array — both safe to pass to
// `pg`'s `client.query(sql, params)`.
export function toSql<RowType extends Row>(
    relation: Relation<RowType>,
): EmitResult {
    const context: EmitContext = { nextAliasNumber: 1, params: [] }
    const emitted = emitRelation(relation, context)
    return { sql: emitted.sql, params: context.params }
}

function nextAlias(context: EmitContext): string {
    return `a${context.nextAliasNumber++}`
}

function emitRelation(
    relation: Relation,
    context: EmitContext,
): EmittedRelation {
    switch (relation.kind) {
        case 'Table':
            return emitTable(relation, context)
        case 'Restrict':
            return emitRestrict(relation, context)
    }
}

// Emit a base table reference as `SELECT a.col, ... FROM tbl AS a`.
// The columns are listed explicitly so the rows from Postgres line
// up with the declared row type even when the live table has more
// columns than we know about.
function emitTable<RowType extends Row>(
    relation: TableRelation<RowType>,
    context: EmitContext,
): EmittedRelation {
    const alias = nextAlias(context)
    const columns = relation.columns
        .map((column) => `${quoteIdentifier(alias)}.${quoteIdentifier(column)}`)
        .join(', ')
    return {
        sql:
            `SELECT ${columns} ` +
            `FROM ${quoteIdentifier(relation.name)} AS ${quoteIdentifier(alias)}`,
        alias,
        aliasMap: new Map<Relation, string>([[relation, alias]]),
    }
}

// Emit a Restrict by wrapping its child in a subselect and adding a
// WHERE clause. The wrapping introduces a new alias under which
// every column previously published by the child is now accessible,
// so we rebuild the alias map with that alias before emitting the
// predicate.
function emitRestrict<RowType extends Row>(
    relation: RestrictRelation<RowType>,
    context: EmitContext,
): EmittedRelation {
    const childEmit = emitRelation(relation.source, context)
    const alias = nextAlias(context)
    const aliasMap = new Map<Relation, string>()
    for (const key of childEmit.aliasMap.keys()) {
        aliasMap.set(key, alias)
    }
    aliasMap.set(relation, alias)
    const predicateSql = emitExpression(relation.predicate, aliasMap, context)
    return {
        sql:
            `SELECT * FROM (${childEmit.sql}) ` +
            `AS ${quoteIdentifier(alias)} ` +
            `WHERE ${predicateSql}`,
        alias,
        aliasMap,
    }
}

// Emit a scalar expression. Column references are resolved through
// the supplied alias map; literals push onto the parameter array and
// emit a `$N` placeholder; calls dispatch to a per-operator SQL
// fragment.
function emitExpression(
    expression: Expression,
    aliasMap: ReadonlyMap<Relation, string>,
    context: EmitContext,
): string {
    switch (expression.kind) {
        case 'ColumnRef':
            return emitColumnRef(expression, aliasMap)
        case 'Literal':
            return emitLiteral(expression, context)
        case 'Call':
            return emitCall(expression, aliasMap, context)
    }
}

function emitColumnRef(
    expression: ColumnRef,
    aliasMap: ReadonlyMap<Relation, string>,
): string {
    const alias = aliasMap.get(expression.source)
    if (alias === undefined) {
        throw new Error(
            `column reference to a relation not in scope: "${expression.column}"`,
        )
    }
    return `${quoteIdentifier(alias)}.${quoteIdentifier(expression.column)}`
}

function emitLiteral(expression: Literal, context: EmitContext): string {
    context.params.push(expression.value)
    return `$${context.params.length}`
}

function emitCall(
    expression: Call,
    aliasMap: ReadonlyMap<Relation, string>,
    context: EmitContext,
): string {
    const operands = expression.operands.map((operand) =>
        emitExpression(operand, aliasMap, context),
    )
    switch (expression.operator) {
        case 'equals':
            return `(${operands[0]} = ${operands[1]})`
        case 'greaterThan':
            return `(${operands[0]} > ${operands[1]})`
        case 'and':
            return `(${operands.join(' AND ')})`
        default:
            throw new Error(`unknown call operator: "${expression.operator}"`)
    }
}

// Quote a SQL identifier (table, column, or alias name) by wrapping
// in double quotes and escaping any embedded double quotes. This is
// the standard SQL-conformant way to quote identifiers and lets us
// pass arbitrary names safely.
function quoteIdentifier(name: string): string {
    return `"${name.replace(/"/g, '""')}"`
}
