# Configuration reference for 0.1.x

`quality.config.ts` and `quality.config.json` use [schema version 1](../schemas/config-v1.schema.json). Run from the project directory, or pass `--root`. The CLI looks only in that directory. When both files exist, select one using `--config`. Explicit config paths are relative to the project root. All paths inside the config use that same root.

The TypeScript form accepts a single `import { defineConfig } from 'quality-kit'` followed by `export default defineConfig({...})`. Use strings, booleans, finite numbers, objects and arrays. Comments and trailing commas work in TypeScript. The parser rejects spreads, calls, computed keys, duplicates and environment access. JSON must be strict. The editor hint `$schema` is never fetched at runtime.

## Defaults

Preset options override defaults. Each user key overrides the corresponding preset key. Arrays replace earlier arrays. Set an optional check object to `false` to disable that check. Set `rules` to `[]` to disable local rules.

| Field | Default or behavior |
| --- | --- |
| `schemaVersion` | Required integer `1` in both formats |
| `preset` | `base` |
| `include` | `**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}` |
| `ignore` | Empty |
| `entry` | Runtime entry globs selected by the preset |
| `supportEntry` | `**/*.{test,spec}.{ts,tsx,js,mjs,cjs}` and `scripts/**/*.{ts,js,mjs,cjs}` |
| `format` | `useTabs: false`, `tabWidth: 2`, `singleQuote: true`, `trailingComma: "none"`, `printWidth: 100`, empty `ignore` |
| `lint` | `typeAware: false`, empty `ignore` |
| `typecheck` | `project: "tsconfig.json"` |
| `deadCode` | Empty `devDependencyAllowlist` |
| `duplication` | All selected files, `minLines: 8`, `minTokens: 80`, `threshold: 0`, `severity: "error"` |
| `complexity` | `cyclomatic: 15`, `cognitive: 20`, `severity: "warn"` |
| `architecture` | `cycles: "warn"` |
| `rules` | Empty list of local files or directories |

## Project scope

- `base` takes existing `src/index.ts`, `src/index.js`, `index.ts` and `index.js`. `library` uses source paths from `exports`, `main` or `bin` in package.json. Map a compiled-only library explicitly using `entry`. Exports from public entries can be part of the public API.
- `cloudflare-worker` uses `src/index.ts` and adds `build.ts` and `src/local.ts` as support entries if present. Cloudflare runtime modules are supported. Generate the environment types before running compiler checks.
- Every explicit runtime pattern must match. Missing literal support entries fail. Optional support globs that match nothing appear in `doctor`. The runtime role wins if roles overlap. Fallow also discovers framework and manifest entries. Read the effective list in `doctor`.
- Paths are case-sensitive. Use `*` for one segment, `**/` for zero or more directories, and `{a,b}` for alternatives. Absolute paths, backslashes, parent traversal and negative globs are rejected. Discovery skips symlinks. Explicit inputs cannot follow symlinks.
- Discovery skips `.git`, `node_modules`, `dist`, `build`, `coverage`, `.svelte-kit`, `.astro`, `.wrangler`, `.generated`, `.runtime`, `tmp` and `.wtmp` directories at any depth. It also skips `artifacts/packages/` at the project root. Git ignore rules do not change this selection.
- Format and lint have independent extra ignores. `duplication.include` narrows the same candidate set. The graph includes user-excluded source files as intermediate links. A generated JSON import can resolve by its existence within the project. The compiler checks its full project, including files excluded by the quality config. Lint uses type information only for files in that project. Remaining targets receive standard lint.
- A missing compiler or project fails type checking. A type-aware lint run requires at least one selected TypeScript project file and an enabled `typecheck`. An all-disabled run, an explicit request for a disabled check or a check without input fails with exit code 2.

## Policy examples

See [a library](../examples/library.json) and [a Worker](../examples/worker.json). Adapt the listed files and paths to your project.

Declare a runtime dependency exception only after verifying the packaged application. This suppresses precisely the runtime classification finding for that package. Missing or unused dependencies remain visible. An unused exception fails with `dead-code/stale-exception`.

```json
{
  "schemaVersion": 1,
  "deadCode": {
    "devDependencyAllowlist": [
      { "package": "example-runtime", "reason": "The release build embeds the runtime in its single output file." }
    ]
  }
}
```

The duplication cutoff applies to each clone group. Both minimums must be met. With a zero threshold, any group fails. For a positive threshold the CLI compares `duplicated lines × 100` with `analyzed lines × threshold`. Equality passes. Fallow excludes files too short to form a clone from its line statistics. Each reported group has one primary position. The other instances appear in `related`.

Complexity findings use strict greater-than comparisons for each score. Set `severity` to `"warn"` or `"error"` for duplication and complexity. Use `architecture.cycles` for circular imports. Type-aware lint uses the pinned oxlint-tsgolint backend. Compiler diagnostics belong to `typecheck`.

## Local rules

Add `"rules": ["quality/rules"]` and place [the example rule](../examples/no-debug.yml) in that directory. The scanner reads YAML in path order. Supported fields are `id`, `language`, `severity`, `message` and `rule`. Use unique IDs, a nonempty message, `TypeScript`, `Tsx` or `JavaScript`, and `warning` or `error`. Use static message text to keep matched source out of reports. Rule files can contain multiple documents separated by `---`. Empty directories and invalid or duplicate rules are configuration errors.

## Diagnostics

The [report schema](../schemas/report-v1.schema.json) describes the wire format. Execution limits are five minutes and 96 MiB combined output for each child process. Engine failures return 2. Rerun the failed check against the same root and config. Intentional exceptions should have regression tests for both application and expiry.
