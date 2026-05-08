// Operator constructors for Relation expressions. Each constructor
// builds and returns a new Relation node; the work of turning that
// tree into SQL happens in src/sql/emit.ts.
//
// Operators land here as the milestones progress. Currently: table,
// restrict, project, rename.

import type { Expression } from './expression.js'
import type {
    ProjectRelation,
    Relation,
    RenameRelation,
    Row,
} from './relation.js'
import { makeRowProxy, type RowProxy } from './column-proxy.js'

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
    return { kind: 'Table', name, columns }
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
        kind: 'Restrict',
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
        kind: 'Project',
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
    ) as ReadonlyArray<keyof RenamedRow & string>
    const node: RenameRelation<RenamedRow> = {
        kind: 'Rename',
        source,
        fromKey,
        toKey,
        columns: renamedColumns,
    }
    return node
}
