// Expression emission. Compiles a scalar Expression tree to a SQL
// fragment string, accumulating any Literal values as bound
// parameters on the EmitContext. The relation emitter (emit-
// relation.ts) calls into here whenever it needs to render a
// predicate or other expression — restrict's WHERE clause is the
// canonical case.
//
// Identifier helpers (`qualify`, `quoteIdentifier`) live here
// because the expression emitter needs them for ColumnRef rendering;
// the relation emitter imports them from this module rather than
// duplicating the logic.

import type {
  Call,
  ColumnRef,
  Expression,
  Literal,
} from "../core/expression.js"
import type { Relation } from "../core/relation.js"
import type { EmitContext } from "./emit.js"

// Emit a scalar expression. Column references are resolved through
// the supplied alias map; literals push onto the parameter array and
// emit a `$N` placeholder; calls dispatch through the per-operator
// emitter table.
export function emitExpression(
  expression: Expression,
  aliasMap: ReadonlyMap<Relation, string>,
  context: EmitContext,
): string {
  switch (expression.kind) {
    case "ColumnRef":
      return emitColumnRef(expression, aliasMap)
    case "Literal":
      return emitLiteral(expression, context)
    case "Call":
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
  return qualify(alias, expression.column)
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
  const emit = CALL_EMITTERS.get(expression.operator)
  if (emit === undefined) {
    throw new Error(`unknown call operator: "${expression.operator}"`)
  }
  return emit(operands)
}

// Per-operator SQL fragment templates. Adding a new builder means
// adding one line here plus the builder itself; no switch case to
// update. Keep the operator string in sync with the `operator` field
// the builder writes into its Call node (src/core/builders.ts).
const CALL_EMITTERS: ReadonlyMap<
  string,
  (operands: ReadonlyArray<string>) => string
> = new Map([
  ["equals", (operands) => `(${operands[0]} = ${operands[1]})`],
  ["greaterThan", (operands) => `(${operands[0]} > ${operands[1]})`],
  ["and", (operands) => `(${operands.join(" AND ")})`],
  ["or", (operands) => `(${operands.join(" OR ")})`],
  ["not", (operands) => `(NOT ${operands[0]})`],
  ["isNull", (operands) => `(${operands[0]} IS NULL)`],
  ["isNotNull", (operands) => `(${operands[0]} IS NOT NULL)`],
  [
    "isDistinctFrom",
    (operands) => `(${operands[0]} IS DISTINCT FROM ${operands[1]})`,
  ],
  [
    "isNotDistinctFrom",
    (operands) => `(${operands[0]} IS NOT DISTINCT FROM ${operands[1]})`,
  ],
])

// Qualify a column name with an alias, quoting both parts.
export function qualify(alias: string, column: string): string {
  return `${quoteIdentifier(alias)}.${quoteIdentifier(column)}`
}

// Quote a SQL identifier (table, column, or alias name) by wrapping
// in double quotes and escaping any embedded double quotes. This is
// the standard SQL-conformant way to quote identifiers and lets us
// pass arbitrary names safely.
export function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`
}
