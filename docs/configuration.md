# Configuration reference for 0.2.x

`quality.config.ts` and `quality.config.json` use [schema version 1](../schemas/config-v1.schema.json). Run from the project directory, or pass `--root`. The CLI looks only in that directory. When both files exist, select one using `--config`. Explicit config paths are relative to the project root. Root lists are relative to the project. Schema and migration paths are relative to each database root.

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

## Framework modules

Add `modules` only to describe project boundaries or a different database layout. Paths in `roots` are directories, including `.` for the current package. The scanner uses package manifests and source roots to separate applications. A listed root must exist, and every active package must be represented. Run once per TypeScript project when compiler settings differ.

~~~json
{
  "schemaVersion": 1,
  "modules": {
    "elysia": { "roots": ["apps/api"] },
    "drizzle": {
      "roots": ["packages/db"],
      "schema": "src/tables",
      "migrations": "db/migrations"
    },
    "migration": { "base": "refs/remotes/origin/prod" }
  }
}
~~~

- `elysia.roots` and `drizzle.roots` describe whole packages. The analyzer uses application sources and excludes test directories, test and declaration files, fixtures and build outputs. Core check filters such as `ignore` cannot hide detected framework code. Per-rule toggles, baselines for accepting violations and file exceptions are unsupported.
- `drizzle.schema` defaults to `src/libs/db/schema`. PostgreSQL table definitions belong there. A separate DB package can declare its own location. Put SQL history in the Drizzle output directory. A dynamic `out` requires `drizzle.migrations`. Recognizable artifact directories are still checked independently.
- `migration.base` accepts a local Git ref or commit. CLI `--base` takes precedence. Without either setting, the release comparison tries `refs/remotes/origin/prod` followed by `refs/heads/prod`. Missing required Git metadata produces exit 2. The CLI never fetches or modifies Git state.
- `check --json` adds `mode` and reports each active module in `checks`. Framework diagnostics include `suggestion` and `guide`. `guide --json` reports detected roots. `guide ELY005 --json` reads only the packaged rule and guide.

### CI example

Prepare the base commit in the CI checkout. An ordinary PR runs `quality-kit check`. A GitHub Actions PR targeting `prod` enables release mode automatically. To compare with the exact event commit after checkout and installation, add this step.

~~~yaml
- name: Check production migration history
  if: github.event_name == 'pull_request' && github.base_ref == 'prod'
  env:
    PROD_COMMIT: ${{ github.event.pull_request.base.sha }}
  run: ./node_modules/.bin/quality-kit check --release --base "$PROD_COMMIT" --max-warnings 0
~~~

Use a checkout containing the compared commits, for instance `fetch-depth: 0`. In other CI systems pass `--release` on production PRs explicitly. Run database upgrades and application contract tests in the owning project. See the [framework guide](public/en/standards.md).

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
