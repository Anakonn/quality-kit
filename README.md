# Quality Kit

[User guides](https://github.com/Anakonn/quality-kit/blob/main/docs/public/en/index.md) · [한국어 사용 안내](https://github.com/Anakonn/quality-kit/blob/main/docs/public/ko/index.md)

[한국어 시작 가이드](https://github.com/Anakonn/quality-kit/blob/main/docs/ko.md) · [Configuration reference](https://github.com/Anakonn/quality-kit/blob/main/docs/configuration.md) · [MIT](./LICENSE)

Run `quality-kit check` locally and in CI to check formatting, lint rules, TypeScript types, unused code, dependency declarations, duplication, complexity and import cycles. Add local ast-grep rules for your own conventions. Each check can run separately with the same configuration and file selection.

Version 0.2 detects Elysia, PostgreSQL Drizzle schemas and migration histories per workspace package. The core checks still target one TypeScript project per invocation. Use Node.js 24 or 26 on Linux x64 or macOS arm64. Bun projects also need Node on PATH. Type checking requires TypeScript 7 in your project. Quality Kit pins its analysis tools and works offline after installation.

## Install from npm

Choose one command in your project. If you already use TypeScript 7, omit `typescript@7` to keep your existing version.

```sh
npm install --save-dev --save-exact quality-kit@0.2.0 typescript@7
pnpm add -D -E --ignore-scripts quality-kit@0.2.0 typescript@7
bun add --dev --exact quality-kit@0.2.0 typescript@7
```

The pnpm command skips install scripts for this invocation. Quality Kit works on the supported platforms without the `@ast-grep/cli` postinstall step.

Add `"quality": "quality-kit check"` to `scripts` in your project's `package.json` if no script already calls Quality Kit. This lets the unused dependency check see how the project uses the CLI. Then run these commands from the project root.

```sh
./node_modules/.bin/quality-kit doctor
./node_modules/.bin/quality-kit check
mkdir -p .wtmp
./node_modules/.bin/quality-kit check --json --max-warnings 0 > .wtmp/quality-report.json
```

Quality Kit skips `.wtmp/`, `.generated/`, `.runtime/` and the project’s `artifacts/packages/` directory when looking for sources. Keep only disposable diagnostics in `.wtmp/` and add `/.wtmp/` to the root `.gitignore`. Save reports needed by later steps as separate artifacts.

## Choose a preset

Without a config, `base` looks for `src/index.ts`, `src/index.js`, `index.ts` and `index.js`. Use `library` to expose source entries from `package.json`, or `cloudflare-worker` for a Worker with `src/index.ts`. Declare `entry` explicitly if your package only exports built files.

```sh
quality-kit init --preset cloudflare-worker
quality-kit init --preset cloudflare-worker --write
```

The second command creates `quality.config.ts` exclusively. Edit it using plain literals. The CLI parses this file without executing it.

```ts
import { defineConfig } from 'quality-kit';

export default defineConfig({
  schemaVersion: 1,
  preset: 'cloudflare-worker',
  entry: ['src/index.ts'],
  lint: { typeAware: true },
  duplication: { include: ['src/**/*.ts'], minLines: 8, minTokens: 80, threshold: 0 }
});
```

A `quality.config.json` file with the same object also works. See the [configuration schema](./schemas/config-v1.schema.json) and the [report schema](./schemas/report-v1.schema.json).

## Commands

| Command | What to expect |
| --- | --- |
| `init` | Preview a preset. Use `--write` to create a new config. |
| `doctor` | Show effective entries, enabled checks, scope, overlapping configuration and tool versions. |
| `check` | Run all enabled checks. Independent checks continue after a failure. |
| `check --release [--base <ref>]` | Check migration order and production history against a local Git ref or commit. |
| `guide [technology [topic]]` | List detected roots and read an offline `elysia`, `drizzle`, `migration` or `api` guide. |
| `guide <rule-id>` | Show where a rule applies, examples and a fix. Supports `--json`. |
| `format` | Oxfmt checks style. `--write` formats the selected files and checks them again. |
| `lint` | Oxlint correctness rules and unused variables. Optional type-aware rules include floating promises. |
| `typecheck` | Run the project's TypeScript 7 compiler with `--noEmit`. |
| `dead-code` | Fallow checks unused files, symbols, types, dependencies, missing imports and runtime use of dev dependencies. |
| `dupes` | Fallow mild mode. The default limit fails on the first 8-line, 80-token clone group. |
| `complexity` | Warn when a function exceeds cyclomatic complexity 15 or cognitive complexity 20. |
| `architecture` | Warn once for each circular import path. |
| `rules` | Run local YAML rules with ast-grep. Empty by default. |

Use `--root <dir>` to choose the project, and `--config <file>` for a specific config under that root. `init` supports `--root` and `--preset`. Check commands support `--json` and `--max-warnings <n>`. `doctor` supports `--json`. Use `quality-kit <command> --help` for exact options.

| Exit | Meaning |
| --- | --- |
| 0 | Checks completed within policy. Warnings alone pass by default. |
| 1 | A rule failed or the total warning count exceeded the limit. |
| 2 | Invalid arguments, missing inputs, bad configuration, tool failure or unreadable output. Fix these before trusting the result. |
| 130 | Interrupted. A full report may be unavailable. |

JSON mode prints one document to stdout. Consume the stable `ruleId`, `severity` and `location` fields. Positions start at 1 and use UTF-16 columns. Related clone and cycle locations appear in `related`. A tool failure takes precedence over rule failures. A warning budget applies once across the whole run.

## Elysia and Drizzle

Three modules activate independently. Run `quality-kit guide` to see the detected roots. Static analysis requires no framework installation. An Eden client or type import alone leaves server checks off.

| Rules | Focus |
| --- | --- |
| `ELY001–006` | Separate application assembly, controllers, services and models. Check feature boundaries, JSON contracts and public field selection. |
| `DRZ001–006` | Check PostgreSQL table locations, SQL names, timestamps, foreign key deletion and provably duplicate indexes. |
| `MIG001–002` | Check SQL, snapshots, journal or parent links and custom migration documentation. |
| `MIG003–004` | Protect the production baseline and check new migration order during a release. |

~~~sh
quality-kit guide elysia structure
quality-kit guide DRZ005 --json
quality-kit guide migration custom
quality-kit check --release --base origin/prod --json
~~~

A GitHub Actions PR targeting `prod` automatically enables release mode for `check`. Prepare the comparison commit locally. The default search checks `origin/prod` and then local `prod`. The CLI never fetches a branch. Projects without managed migrations need no production branch.

Read the [walkthrough](https://github.com/Anakonn/quality-kit/blob/main/docs/public/en/standards.md) and [0.2.0 upgrade notes](https://github.com/Anakonn/quality-kit/blob/main/docs/releases/0.2.0.md). Keep the prior exact version until your project passes all applicable checks. There are no per-file suppressions for these modules.

## Operating boundaries

- The only writing modes are `init --write` and `format --write`. The latter can update a subset before failing. Inspect `changedFiles` and your version-control diff.
- The analyzer creates temporary working directories for each run and removes them on exit. It does not download rules, install updates, send source code or collect telemetry. The CLI never dispatches project scripts.
- Install dependencies you trust. TypeScript itself comes from the inspected project. Run untrusted changes in an isolated CI job without credentials. Review local rule messages and paths before sharing reports.
- Static analysis covers visible declarations and recognized migration layouts. Test dynamic routing, response bodies, transaction behavior and database upgrades separately.

## Development

```sh
git clone https://github.com/Anakonn/quality-kit.git
cd quality-kit
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm run lint
pnpm run quality
node scripts/compat.mjs
node scripts/smoke.mjs all
```

The compatibility test installs pinned frameworks in disposable projects, exercises valid and rejected HTTP requests and runs Drizzle Kit. The smoke test packs the CLI once, checks the file list and installs it in separate npm, pnpm and Bun projects. Each installation runs the eight core checks, offline guides and passing and failing standards fixtures. Replace `all` with one manager name to test only that manager. Use `npm pack --ignore-scripts` after building to keep a local tarball.

CI exercises the supported Node and OS combinations and runs the Linux test suite in a network namespace with networking disabled. See the [release procedure](https://github.com/Anakonn/quality-kit/blob/main/docs/releasing.md) and [dependency notices](./NOTICE.md).
