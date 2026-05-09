// Operator constructors for Relation expressions. Each constructor
// builds and returns a new Relation node; the work of turning that
// tree into SQL happens in src/sql/emit.ts.
//
// Operators land here as the milestones progress. Currently: table,
// restrict, project, rename, product, join, union, difference.

import type { Expression } from "./expression.js"
import type {
  DifferenceRelation,
  DivideRelation,
  ProductRelation,
  ProjectRelation,
  Relation,
  RenameRelation,
  RestrictRelation,
  Row,
  UnionRelation,
} from "./relation.js"
import { makeRowProxy, type RowProxy } from "./column-proxy.js"

// Force TypeScript to display a computed object type as a flat
// object literal rather than as the chain of operations that
// produced it. Structurally identical to the input — only the
// hover/error rendering changes — so assignability is unaffected.
type Prettify<RowType> = { [Key in keyof RowType]: RowType[Key] } & {}

// Build a Relation node for a base table. The caller supplies the
// row type as a generic parameter and a list of columns matching
// that type's keys; the latter is used by the emitter to produce an
// explicit column list and to drive predicate proxies.
export function table<RowType extends Row>(
  name: string,
  columns: ReadonlyArray<keyof RowType & string>,
): Relation<RowType> {
  return { kind: "Table", name, columns }
}

// Filter a relation to rows satisfying `predicate`. The predicate is
// a lambda that receives a column proxy whose property accesses
// produce ColumnRef values; combining those with the expression
// builders (equals, greaterThan, and, ...) yields the predicate
// expression.
export function restrict<RowType extends Row>(
  source: Relation<RowType>,
  predicate: (row: RowProxy<RowType>) => Expression<boolean>,
): Relation<RowType> {
  const proxy = makeRowProxy(source, source.columns)
  return {
    kind: "Restrict",
    source,
    predicate: predicate(proxy),
    columns: source.columns,
  }
}

// Narrow a relation to a chosen subset of columns. The result type
// is the picked subset, prettified so editor hovers display it as a
// flat object literal instead of `Pick<UsersRow, 'id' | 'name'>`.
export function project<
  RowType extends Row,
  SelectedKeys extends ReadonlyArray<keyof RowType & string>,
>(
  source: Relation<RowType>,
  ...columns: SelectedKeys
): Relation<Prettify<Pick<RowType, SelectedKeys[number]>>> {
  type ProjectedRow = Prettify<Pick<RowType, SelectedKeys[number]>>
  const node: ProjectRelation<ProjectedRow> = {
    kind: "Project",
    source,
    columns: columns as ReadonlyArray<keyof ProjectedRow & string>,
  }
  return node
}

// Rename a single column. The result type substitutes `toKey` for
// `fromKey` in the row shape, prettified so the result reads as a
// single flat object instead of `Omit<UsersRow, 'country'> & { nation:
// ... }`.
export function rename<
  RowType extends Row,
  FromKey extends keyof RowType & string,
  ToKey extends string,
>(
  source: Relation<RowType>,
  fromKey: FromKey,
  toKey: ToKey,
): Relation<
  Prettify<Omit<RowType, FromKey> & { [Key in ToKey]: RowType[FromKey] }>
> {
  type RenamedRow = Prettify<
    Omit<RowType, FromKey> & { [Key in ToKey]: RowType[FromKey] }
  >
  const renamedColumns = source.columns.map((column) =>
    column === fromKey ? toKey : column,
  ) as unknown as ReadonlyArray<keyof RenamedRow & string>
  const node: RenameRelation<RenamedRow> = {
    kind: "Rename",
    source,
    fromKey,
    toKey,
    columns: renamedColumns,
  }
  return node
}

// Cartesian product of two relations. The combined row type is
// `LeftRow & RightRow`; the resulting columns array concatenates
// the two sides in left-then-right order.
//
// Classical RA defines the product only when the two sides share no
// attribute names — otherwise the result has duplicated columns. We
// enforce the same precondition at runtime: if a column name
// appears on both sides, the constructor throws and points the
// caller at the rename operator. (Tightening this to a compile-time
// check is an open design question on the project plan.)
export function product<LeftRow extends Row, RightRow extends Row>(
  left: Relation<LeftRow>,
  right: Relation<RightRow>,
): Relation<Prettify<LeftRow & RightRow>> {
  const leftColumnSet = new Set<string>(left.columns)
  for (const column of right.columns) {
    if (leftColumnSet.has(column)) {
      throw new Error(
        `cannot take product of relations with shared column "${column}"; ` +
          "rename one side first",
      )
    }
  }
  type CombinedRow = Prettify<LeftRow & RightRow>
  const combinedColumns = [...left.columns, ...right.columns] as ReadonlyArray<
    keyof CombinedRow & string
  >
  const node: ProductRelation<CombinedRow> = {
    kind: "Product",
    left,
    right,
    columns: combinedColumns,
  }
  return node
}

// Join two relations on a predicate. Synthesised as a Restrict over
// a Product: the predicate receives one column proxy per side, and
// the resulting tree is restrict(product(left, right), predicate).
// Naming the operator separately is mostly ergonomic — the user
// gets two named proxies instead of one merged one.
export function join<LeftRow extends Row, RightRow extends Row>(
  left: Relation<LeftRow>,
  right: Relation<RightRow>,
  predicate: (
    leftRow: RowProxy<LeftRow>,
    rightRow: RowProxy<RightRow>,
  ) => Expression<boolean>,
): Relation<Prettify<LeftRow & RightRow>> {
  const productRelation = product(left, right)
  const leftProxy = makeRowProxy(left, left.columns)
  const rightProxy = makeRowProxy(right, right.columns)
  type CombinedRow = Prettify<LeftRow & RightRow>
  const node: RestrictRelation<CombinedRow> = {
    kind: "Restrict",
    source: productRelation,
    predicate: predicate(leftProxy, rightProxy),
    columns: productRelation.columns as ReadonlyArray<
      keyof CombinedRow & string
    >,
  }
  return node
}

// Union of two relations. Both sides must have the same attribute
// set; the type system pins them to the same RowType, and we also
// check at construction time that the `columns` arrays cover the
// same set of names. The result presents columns in `left`'s order
// (the emitter canonicalises `right` to match).
export function union<RowType extends Row>(
  left: Relation<RowType>,
  right: Relation<RowType>,
): Relation<RowType> {
  assertSameColumnSet(left, right, "union")
  const node: UnionRelation<RowType> = {
    kind: "Union",
    left,
    right,
    columns: left.columns,
  }
  return node
}

// Difference of two relations: rows in `left` but not in `right`.
// Same column-set precondition as union.
export function difference<RowType extends Row>(
  left: Relation<RowType>,
  right: Relation<RowType>,
): Relation<RowType> {
  assertSameColumnSet(left, right, "difference")
  const node: DifferenceRelation<RowType> = {
    kind: "Difference",
    left,
    right,
    columns: left.columns,
  }
  return node
}

// Divide a dividend relation by a divisor. Answers the question
// "find each X such that for every Y in the divisor, (X, Y) appears
// in the dividend." The divisor's columns must be a strict subset
// of the dividend's; the result has the dividend's columns minus
// the divisor's.
//
// Division is the operator where RA's expressiveness most visibly
// exceeds SQL's natural toolkit — there's no native SQL `÷`. The
// emitter compiles this into a NOT EXISTS over an EXCEPT (the
// "set-difference form"). See docs/notes-division.md for the full
// story.
export function divide<
  DividendRow extends Row,
  MatchKeys extends keyof DividendRow & string,
>(
  dividend: Relation<DividendRow>,
  divisor: Relation<{ readonly [Key in MatchKeys]: DividendRow[Key] }>,
): Relation<Prettify<Omit<DividendRow, MatchKeys>>> {
  const dividendColumnSet = new Set<string>(dividend.columns)
  for (const matchColumn of divisor.columns) {
    if (!dividendColumnSet.has(matchColumn)) {
      throw new Error(
        `cannot divide: divisor column "${matchColumn}" is not a column ` +
          "of the dividend",
      )
    }
  }
  const matchColumnSet = new Set<string>(divisor.columns)
  const resultColumns = dividend.columns.filter(
    (column) => !matchColumnSet.has(column),
  )
  if (resultColumns.length === 0) {
    throw new Error(
      "cannot divide: divisor's columns equal dividend's columns; " +
        "the result would be a 0-column relation",
    )
  }
  type ResultRow = Prettify<Omit<DividendRow, MatchKeys>>
  const node: DivideRelation<ResultRow> = {
    kind: "Divide",
    dividend,
    divisor,
    columns: resultColumns as unknown as ReadonlyArray<
      keyof ResultRow & string
    >,
    matchColumns: divisor.columns as ReadonlyArray<string>,
  }
  return node
}

// Defensive runtime check that two relations expose the same set of
// columns. RA requires this for union and difference; the type
// system requires it too (both are `Relation<RowType>`), but the
// `columns` array can be constructed inconsistently with the row
// type, so we verify directly.
function assertSameColumnSet(
  left: Relation,
  right: Relation,
  operator: string,
): void {
  const leftColumnSet = new Set<string>(left.columns)
  const rightColumnSet = new Set<string>(right.columns)
  for (const column of leftColumnSet) {
    if (!rightColumnSet.has(column)) {
      throw new Error(
        `cannot ${operator} relations with different column sets; ` +
          `column "${column}" is on the left but not the right`,
      )
    }
  }
  for (const column of rightColumnSet) {
    if (!leftColumnSet.has(column)) {
      throw new Error(
        `cannot ${operator} relations with different column sets; ` +
          `column "${column}" is on the right but not the left`,
      )
    }
  }
}
