// Per-operator SQL emission for Relation nodes. Each operator has
// its own emit function returning an EmittedRelation — the SQL
// fragment, the alias under which its rows are now reachable, and
// the alias map that records every Relation now reachable via that
// alias (used by parent operators to resolve ColumnRefs).
//
// Strategy: every operator wraps its child in a subselect with a
// fresh alias `aN`. When a wrapping operator emits `(<child>) AS aN`,
// every relation that was published by the child is reachable via
// aN — `republish` re-keys the alias map to that aN before any
// expressions in the wrapping scope are emitted.

import type {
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
} from "../core/relation.js"
import type { EmitContext } from "./emit.js"
import { emitExpression, qualify, quoteIdentifier } from "./emit-expression.js"

// The result of emitting a single Relation node. `aliasMap` records
// every Relation whose columns are reachable from `sql` via `alias`,
// so a parent wrapping this fragment knows which sources are now
// re-published.
export interface EmittedRelation {
  readonly sql: string
  readonly alias: string
  readonly aliasMap: ReadonlyMap<Relation, string>
}

export function emitRelation(
  relation: Relation,
  context: EmitContext,
): EmittedRelation {
  switch (relation.kind) {
    case "Table":
      return emitTable(relation, context)
    case "Restrict":
      return emitRestrict(relation, context)
    case "Project":
      return emitProject(relation, context)
    case "Rename":
      return emitRename(relation, context)
    case "Product":
      return emitProduct(relation, context)
    case "Union":
      return emitSetOperation(
        relation,
        context,
        context.semantics === "set" ? "UNION" : "UNION ALL",
      )
    case "Difference":
      return emitSetOperation(
        relation,
        context,
        context.semantics === "set" ? "EXCEPT" : "EXCEPT ALL",
      )
    case "Divide":
      return emitDivide(relation, context)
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
  const columnList = relation.columns
    .map((column) => qualify(alias, column))
    .join(", ")
  return {
    sql:
      `SELECT ${columnList} ` +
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
  const aliasMap = republish(childEmit.aliasMap, relation, alias)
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

// Emit a Project by wrapping its child and selecting only the
// projected columns. Under set semantics the SELECT becomes SELECT
// DISTINCT, which is RA-correct (a relation has no duplicates) but
// not how SQL projects by default.
function emitProject<RowType extends Row>(
  relation: ProjectRelation<RowType>,
  context: EmitContext,
): EmittedRelation {
  const childEmit = emitRelation(relation.source, context)
  const alias = nextAlias(context)
  const aliasMap = republish(childEmit.aliasMap, relation, alias)
  const distinct = context.semantics === "set" ? "DISTINCT " : ""
  const columnList = relation.columns
    .map((column) => qualify(alias, column))
    .join(", ")
  return {
    sql:
      `SELECT ${distinct}${columnList} ` +
      `FROM (${childEmit.sql}) AS ${quoteIdentifier(alias)}`,
    alias,
    aliasMap,
  }
}

// Emit a Rename by wrapping its child and reselecting all of the
// source's columns, with the renamed column carrying an `AS new_name`
// alias so the outer scope sees the new name.
function emitRename<RowType extends Row>(
  relation: RenameRelation<RowType>,
  context: EmitContext,
): EmittedRelation {
  const childEmit = emitRelation(relation.source, context)
  const alias = nextAlias(context)
  const aliasMap = republish(childEmit.aliasMap, relation, alias)
  const columnList = relation.source.columns
    .map((column) => {
      const reference = qualify(alias, column)
      if (column === relation.fromKey) {
        return `${reference} AS ${quoteIdentifier(relation.toKey)}`
      }
      return reference
    })
    .join(", ")
  return {
    sql:
      `SELECT ${columnList} ` +
      `FROM (${childEmit.sql}) AS ${quoteIdentifier(alias)}`,
    alias,
    aliasMap,
  }
}

// Emit a Product as a CROSS JOIN of its two children, wrapped under
// a single outer alias. The outer wrap is what gives the product a
// single alias for the EmittedRelation contract — column references
// from either side are resolved through that alias once any parent
// wraps this relation.
function emitProduct<RowType extends Row>(
  relation: ProductRelation<RowType>,
  context: EmitContext,
): EmittedRelation {
  const leftEmit = emitRelation(relation.left, context)
  const rightEmit = emitRelation(relation.right, context)
  const leftAlias = nextAlias(context)
  const rightAlias = nextAlias(context)
  const alias = nextAlias(context)
  const aliasMap = new Map<Relation, string>()
  for (const key of leftEmit.aliasMap.keys()) {
    aliasMap.set(key, alias)
  }
  for (const key of rightEmit.aliasMap.keys()) {
    aliasMap.set(key, alias)
  }
  aliasMap.set(relation, alias)
  const innerSql =
    `SELECT * FROM (${leftEmit.sql}) AS ${quoteIdentifier(leftAlias)} ` +
    `CROSS JOIN (${rightEmit.sql}) AS ${quoteIdentifier(rightAlias)}`
  return {
    sql: `SELECT * FROM (${innerSql}) AS ${quoteIdentifier(alias)}`,
    alias,
    aliasMap,
  }
}

// Emit a Union or Difference as a SQL set operation. Both sides are
// re-selected through a canonicalising wrap so the position-based
// semantics of UNION / EXCEPT match the relation's `columns` order
// even if the two children list their columns differently.
function emitSetOperation<RowType extends Row>(
  relation: UnionRelation<RowType> | DifferenceRelation<RowType>,
  context: EmitContext,
  setOperator: string,
): EmittedRelation {
  const leftEmit = emitRelation(relation.left, context)
  const rightEmit = emitRelation(relation.right, context)
  const leftAlias = nextAlias(context)
  const rightAlias = nextAlias(context)
  const alias = nextAlias(context)
  const leftCanonical = canonicalSelect(
    relation.columns,
    leftEmit.sql,
    leftAlias,
  )
  const rightCanonical = canonicalSelect(
    relation.columns,
    rightEmit.sql,
    rightAlias,
  )
  const aliasMap = new Map<Relation, string>()
  for (const key of leftEmit.aliasMap.keys()) {
    aliasMap.set(key, alias)
  }
  for (const key of rightEmit.aliasMap.keys()) {
    aliasMap.set(key, alias)
  }
  aliasMap.set(relation, alias)
  return {
    sql:
      `SELECT * FROM ` +
      `((${leftCanonical}) ${setOperator} (${rightCanonical})) ` +
      `AS ${quoteIdentifier(alias)}`,
    alias,
    aliasMap,
  }
}

// Emit a Divide as `SELECT DISTINCT result_cols FROM dividend AS o
// WHERE NOT EXISTS (SELECT match_cols FROM divisor EXCEPT SELECT
// match_cols FROM dividend AS i WHERE i.result_cols = o.result_cols)`.
// The dividend appears twice — outer (provides candidate values) and
// inner (filters to *this candidate's* rows for the correlation) —
// each emitted independently with its own internal aliases. The
// correlation is built directly as string fragments, bypassing the
// normal ColumnRef / alias map machinery: division is the only
// operator that produces a correlated subquery, so the plumbing is
// kept self-contained here rather than added to the rest of the
// emitter.
//
// Always emits DISTINCT regardless of the semantics flag — division
// is fundamentally a set operation; "bag division" is not standard.
function emitDivide<RowType extends Row>(
  relation: DivideRelation<RowType>,
  context: EmitContext,
): EmittedRelation {
  const outerEmit = emitRelation(relation.dividend, context)
  const innerEmit = emitRelation(relation.dividend, context)
  const divisorEmit = emitRelation(relation.divisor, context)
  const outerAlias = nextAlias(context)
  const innerAlias = nextAlias(context)
  const divisorAlias = nextAlias(context)
  const wrappingAlias = nextAlias(context)
  const resultColumnList = relation.columns
    .map((column) => qualify(outerAlias, column))
    .join(", ")
  const divisorColumnList = relation.matchColumns
    .map((column) => qualify(divisorAlias, column))
    .join(", ")
  const innerMatchColumnList = relation.matchColumns
    .map((column) => qualify(innerAlias, column))
    .join(", ")
  const correlation = relation.columns
    .map(
      (column) =>
        `${qualify(innerAlias, column)} = ${qualify(outerAlias, column)}`,
    )
    .join(" AND ")
  const innerSql =
    `SELECT DISTINCT ${resultColumnList} ` +
    `FROM (${outerEmit.sql}) AS ${quoteIdentifier(outerAlias)} ` +
    `WHERE NOT EXISTS (` +
    `SELECT ${divisorColumnList} ` +
    `FROM (${divisorEmit.sql}) AS ${quoteIdentifier(divisorAlias)} ` +
    `EXCEPT ` +
    `SELECT ${innerMatchColumnList} ` +
    `FROM (${innerEmit.sql}) AS ${quoteIdentifier(innerAlias)} ` +
    `WHERE ${correlation}` +
    `)`
  return {
    sql: `SELECT * FROM (${innerSql}) AS ${quoteIdentifier(wrappingAlias)}`,
    alias: wrappingAlias,
    aliasMap: new Map<Relation, string>([[relation, wrappingAlias]]),
  }
}

// Wrap a child SQL fragment in a SELECT that lists `columns` in a
// fixed order. Used by Union / Difference so SQL's position-based
// set operators line up correctly even when the child lists its
// columns in a different order.
function canonicalSelect(
  columns: ReadonlyArray<string>,
  childSql: string,
  alias: string,
): string {
  const columnList = columns.map((column) => qualify(alias, column)).join(", ")
  return `SELECT ${columnList} FROM (${childSql}) AS ${quoteIdentifier(alias)}`
}

// Build the alias map for a wrapping operator. After wrapping a
// child as `(<child>) AS alias`, every relation previously
// published by the child is now reachable via `alias`; this helper
// re-keys the child's alias map and adds the wrapping relation
// itself.
function republish(
  childAliasMap: ReadonlyMap<Relation, string>,
  wrapping: Relation,
  alias: string,
): Map<Relation, string> {
  const aliasMap = new Map<Relation, string>()
  for (const key of childAliasMap.keys()) {
    aliasMap.set(key, alias)
  }
  aliasMap.set(wrapping, alias)
  return aliasMap
}

function nextAlias(context: EmitContext): string {
  return `a${context.nextAliasNumber++}`
}
