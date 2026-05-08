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
    Expression,
    ColumnRef,
    Literal,
} from '../core/expression.js'
import type {
    Relation,
    RestrictRel,
    Row,
    TableRel,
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
interface RelationEmit {
    readonly sql: string
    readonly alias: string
    readonly aliasMap: ReadonlyMap<Relation, string>
}

// Compile a Relation expression to SQL. The result is the literal
// SQL text plus the ordered parameter array — both safe to pass to
// `pg`'s `client.query(sql, params)`.
export function toSql<TRow extends Row>(relation: Relation<TRow>): EmitResult {
    const ctx: EmitContext = { nextAliasNumber: 1, params: [] }
    const emit = emitRelation(relation, ctx)
    return { sql: emit.sql, params: ctx.params }
}

function nextAlias(ctx: EmitContext): string {
    return `a${ctx.nextAliasNumber++}`
}

function emitRelation(rel: Relation, ctx: EmitContext): RelationEmit {
    switch (rel.kind) {
        case 'Table':
            return emitTable(rel, ctx)
        case 'Restrict':
            return emitRestrict(rel, ctx)
    }
}

// Emit a base table reference as `SELECT a.col, ... FROM tbl AS a`.
// The columns are listed explicitly so the rows from Postgres line
// up with the declared row type even when the live table has more
// columns than we know about.
function emitTable<TRow extends Row>(
    rel: TableRel<TRow>,
    ctx: EmitContext,
): RelationEmit {
    const alias = nextAlias(ctx)
    const cols = rel.columns
        .map((c) => `${quoteIdentifier(alias)}.${quoteIdentifier(c)}`)
        .join(', ')
    return {
        sql: `SELECT ${cols} FROM ${quoteIdentifier(rel.name)} AS ${quoteIdentifier(alias)}`,
        alias,
        aliasMap: new Map<Relation, string>([[rel, alias]]),
    }
}

// Emit a Restrict by wrapping its child in a subselect and adding a
// WHERE clause. The wrapping introduces a new alias under which
// every column previously published by the child is now accessible,
// so we rebuild the alias map with that alias before emitting the
// predicate.
function emitRestrict<TRow extends Row>(
    rel: RestrictRel<TRow>,
    ctx: EmitContext,
): RelationEmit {
    const childEmit = emitRelation(rel.source, ctx)
    const alias = nextAlias(ctx)
    const aliasMap = new Map<Relation, string>()
    for (const key of childEmit.aliasMap.keys()) {
        aliasMap.set(key, alias)
    }
    aliasMap.set(rel, alias)
    const predicateSql = emitExpression(rel.predicate, aliasMap, ctx)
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
// emit a `$N` placeholder; calls dispatch to a per-op SQL fragment.
function emitExpression(
    expr: Expression,
    aliasMap: ReadonlyMap<Relation, string>,
    ctx: EmitContext,
): string {
    switch (expr.kind) {
        case 'ColumnRef':
            return emitColumnRef(expr, aliasMap)
        case 'Literal':
            return emitLiteral(expr, ctx)
        case 'Call':
            return emitCall(expr, aliasMap, ctx)
    }
}

function emitColumnRef(
    expr: ColumnRef,
    aliasMap: ReadonlyMap<Relation, string>,
): string {
    const alias = aliasMap.get(expr.source)
    if (alias === undefined) {
        throw new Error(
            `column reference to a relation not in scope: "${expr.column}"`,
        )
    }
    return `${quoteIdentifier(alias)}.${quoteIdentifier(expr.column)}`
}

function emitLiteral(expr: Literal, ctx: EmitContext): string {
    ctx.params.push(expr.value)
    return `$${ctx.params.length}`
}

function emitCall(
    expr: Call,
    aliasMap: ReadonlyMap<Relation, string>,
    ctx: EmitContext,
): string {
    const args = expr.args.map((arg) => emitExpression(arg, aliasMap, ctx))
    switch (expr.op) {
        case 'eq':
            return `(${args[0]} = ${args[1]})`
        case 'gt':
            return `(${args[0]} > ${args[1]})`
        case 'and':
            return `(${args.join(' AND ')})`
        default:
            throw new Error(`unknown call op: "${expr.op}"`)
    }
}

// Quote a SQL identifier (table, column, or alias name) by wrapping
// in double quotes and escaping any embedded double quotes. This is
// the standard SQL-conformant way to quote identifiers and lets us
// pass arbitrary names safely.
function quoteIdentifier(name: string): string {
    return `"${name.replace(/"/g, '""')}"`
}
