// Compose a value through a series of unary functions, left to
// right. `pipe(x, f, g, h)` is equivalent to `h(g(f(x)))`. Each
// step's input type is the previous step's output type, so a chain
// of operations reads top-to-bottom while preserving full type
// inference.
//
// Overloads cover chains of up to nine functions — beyond that the
// technique stops earning its keep, and you should factor the chain
// into named intermediate values.
//
// Within mortise, the intended use is to compose RA operators where
// each step is a `Relation` lambda:
//
//     pipe(
//         users,
//         (rel) => restrict(rel, (row) => greaterThan(row.age, 18)),
//         (rel) => project(rel, "id", "name"),
//     )
//
// The lambda-step form (rather than curried operators) keeps the
// row-type inference inside `restrict` working without any extra
// type machinery.

export function pipe<A>(value: A): A
export function pipe<A, B>(value: A, ab: (a: A) => B): B
export function pipe<A, B, C>(value: A, ab: (a: A) => B, bc: (b: B) => C): C
export function pipe<A, B, C, D>(
  value: A,
  ab: (a: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
): D
export function pipe<A, B, C, D, E>(
  value: A,
  ab: (a: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E,
): E
export function pipe<A, B, C, D, E, F>(
  value: A,
  ab: (a: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E,
  ef: (e: E) => F,
): F
export function pipe<A, B, C, D, E, F, G>(
  value: A,
  ab: (a: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E,
  ef: (e: E) => F,
  fg: (f: F) => G,
): G
export function pipe<A, B, C, D, E, F, G, H>(
  value: A,
  ab: (a: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E,
  ef: (e: E) => F,
  fg: (f: F) => G,
  gh: (g: G) => H,
): H
export function pipe<A, B, C, D, E, F, G, H, I>(
  value: A,
  ab: (a: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E,
  ef: (e: E) => F,
  fg: (f: F) => G,
  gh: (g: G) => H,
  hi: (h: H) => I,
): I
export function pipe(
  value: unknown,
  ...functions: ReadonlyArray<(input: unknown) => unknown>
): unknown {
  return functions.reduce((accumulator, fn) => fn(accumulator), value)
}
