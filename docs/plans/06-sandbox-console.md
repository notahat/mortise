# Sandbox console for mortise

## Context

Mortise queries are currently exercised in two places: the test suite
(`test/helpers/schema.ts` + Vitest) and consumer code that imports
`execute(relation, client)` directly. Neither is a comfortable spot to
poke at queries interactively while developing or learning. We want a
TypeScript REPL with all the mortise primitives pre-imported, a richer
seed dataset to query against, and a wrapper that hides the
client-passing ceremony so a session looks like:

```
> await run(users)
[ … rows … ]
> await run(restrict(users, (r) => greaterThan(r.age, 30)))
[ … rows … ]
```

The sandbox is a dev tool, not part of the published package.

## Decisions (settled via grilling)

- Runner: `tsx` as a devDependency. Boot script uses Node's `repl` module.
- Invocation: `npm run sandbox`.
- Database: `mortise_sandbox`, separate from `mortise_test`.
- Connection: same libpq env var pattern as tests; admin connection
  on the `postgres` DB to drop/recreate on every start.
- Lifecycle: drop & recreate on every start. Single `Client`, eager
  connect at boot, closed on REPL `exit`.
- Wrapper API: global `run(relation)` that calls `execute(relation, client)`.
- Fixture: same schema as test fixtures (users / roles / enrollments /
  required_courses), with a richer seed. DDL is duplicated into the
  sandbox file; we accept the duplication to avoid restructuring the
  test setup.
- File layout: `fixture.sql` combines DDL + seed (matches the test
  pattern). Setup logic lives inside `start.ts`.
- REPL context: mortise primitives, the four pre-built table relations,
  `run`, and the raw `client`.

## Files

New:
- `sandbox/fixture.sql` — DDL identical in shape to
  `test/fixtures/schema.sql`, followed by a richer seed (~30–60 users
  with varied ages/countries, roles spread so some users have multiple
  and some have none, enrollments covering and missing required
  courses, etc.).
- `sandbox/schema.ts` — mirrors `test/helpers/schema.ts:1` (Row
  interfaces + `table()` constants for `users`, `roles`, `enrollments`,
  `requiredCourses`).
- `sandbox/start.ts` — entry point. Resets `mortise_sandbox`, applies
  `fixture.sql`, opens a long-lived `Client`, starts a Node REPL,
  populates `replServer.context` with mortise primitives + table
  relations + `run` + `client`, hooks `exit` to call `client.end()`.
- `docs/plans/06-sandbox-console.md` — this plan, committed before work.

Modified:
- `package.json` — add `tsx` devDep and `"sandbox": "tsx sandbox/start.ts"` script.

## Existing utilities to reuse / mirror

- `src/runtime/execute.ts:execute` — `run` is `(rel) => execute(rel, client)`.
- `src/index.ts` — barrel for `import * as mortise from "../src/index.js"`,
  to bulk-assign primitives onto `replServer.context`.
- `test/setup.ts:resetTestDatabase` and `applySchema` — the drop /
  create / load-SQL pattern we copy (not import; this is dev-tool code
  and we don't want to spread test-helper imports into a separate
  surface).
- `test/helpers/schema.ts` — exact template for `sandbox/schema.ts`.

## Incremental steps

Each step ends with a manual verification and a commit. No automated
tests: the sandbox has no behavior of its own beyond starting a REPL
and proxying to `execute`, which is already covered by integration
tests. Per CLAUDE.md, "skip TDD when the change has no testable
behavior" applies.

### Step 0 — commit the plan
- Copy this plan to `docs/plans/06-sandbox-console.md`.
- Commit.

### Step 1 — wiring: tsx + npm script + empty entry point
- Add `tsx` to `devDependencies`.
- Add `"sandbox": "tsx sandbox/start.ts"` to scripts.
- Create `sandbox/start.ts` with a stub that just `console.log`s
  "sandbox starting" and exits.
- Verify: `npm install`, then `npm run sandbox` prints the message.
- Commit.

### Step 2 — fixture and schema files
- Create `sandbox/fixture.sql` (DDL identical in shape to
  `test/fixtures/schema.sql`, plus richer seed data).
- Create `sandbox/schema.ts` (Row interfaces + `table()` constants).
- Verify: `npm run typecheck` is clean.
- Commit.

### Step 3 — DB reset + schema load
- In `sandbox/start.ts`: implement `resetSandboxDatabase()` and
  `applyFixture()` (copies of the test setup pattern, parameterised on
  `mortise_sandbox` and `sandbox/fixture.sql`). Call them before the
  stub log.
- Verify: `npm run sandbox` recreates the DB; `psql-18 -d
  mortise_sandbox -c 'select count(*) from users'` shows the seed
  count.
- Commit.

### Step 4 — start the REPL with the full context
- In `sandbox/start.ts`: open a `Client` against `mortise_sandbox`,
  call `repl.start({ prompt: "mortise> " })`, assign all of
  `import * as mortise` plus the four table relations from
  `sandbox/schema.ts`, plus `run` and `client`, onto
  `replServer.context`. Hook `replServer.on('exit', () =>
  client.end())`.
- Verify manually:
  - `npm run sandbox` shows the `mortise> ` prompt.
  - `await run(users)` returns rows.
  - `await run(restrict(users, (r) => greaterThan(r.age, 30)))` returns
    a filtered subset.
  - `await client.query('select 1')` works.
  - Pressing Ctrl-D exits cleanly with no unhandled-promise warnings.
- Commit.

## Verification (end-to-end)

After all steps:
1. `npm install` — installs `tsx`.
2. `npm run sandbox` — prompt appears, DB has been recreated.
3. At the prompt:
   - `users` evaluates to a `TableRelation` literal (no run yet).
   - `await run(users)` returns the seeded rows.
   - `await run(restrict(roles, (r) => equals(r.role, literal("admin"))))`
     filters as expected.
   - `await client.query("select count(*) from enrollments")` returns
     a sensible count.
4. Ctrl-D exits cleanly.
5. `npm test` still passes (the sandbox must not interfere with the
   test DB).
6. `npm run typecheck` is clean.
