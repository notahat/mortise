// Mapping from Postgres type names (as returned by
// `information_schema.columns.data_type`) to the TypeScript type
// strings the codegen emits. Anything not in the dictionary falls
// through to `unknown`, so users can lean on the generated types for
// the common cases and reach for the underlying SQL when they hit a
// type rhubarb doesn't model yet.
//
// Choices worth noting:
//
//   - `bigint` / `numeric` / `decimal` map to `string`. The pg
//     driver returns these as strings by default to avoid the JS
//     Number precision cliff, so the TS type follows the wire.
//   - `json` / `jsonb` map to `unknown`. We don't try to infer a
//     shape; users who want one can declare it themselves.
//   - `bytea` maps to `Uint8Array`, which is the platform-agnostic
//     spelling of pg's `Buffer` return type.

const PG_TO_TS: ReadonlyMap<string, string> = new Map([
  ["text", "string"],
  ["character varying", "string"],
  ["character", "string"],
  ["varchar", "string"],
  ["char", "string"],
  ["uuid", "string"],
  ["integer", "number"],
  ["smallint", "number"],
  ["real", "number"],
  ["double precision", "number"],
  ["bigint", "string"],
  ["numeric", "string"],
  ["decimal", "string"],
  ["boolean", "boolean"],
  ["timestamp", "Date"],
  ["timestamp without time zone", "Date"],
  ["timestamp with time zone", "Date"],
  ["date", "Date"],
  ["json", "unknown"],
  ["jsonb", "unknown"],
  ["bytea", "Uint8Array"],
])

export function pgTypeToTypeScript(pgType: string): string {
  return PG_TO_TS.get(pgType) ?? "unknown"
}
