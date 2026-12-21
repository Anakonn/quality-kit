# Quality Kit

[한국어 시작 가이드](https://github.com/Anakonn/quality-kit/blob/main/docs/ko.md) · [Configuration reference](https://github.com/Anakonn/quality-kit/blob/main/docs/configuration.md) · [MIT](./LICENSE)

Run `quality-kit check` locally and in CI to check formatting, lint rules, TypeScript types, unused code, dependency declarations, duplication, complexity and import cycles. Add local ast-grep rules for your own conventions. Each check can run separately with the same configuration and file selection.

Version 0.1.0 targets one package and one TypeScript project. Use Node.js 24 or 26 on Linux x64 or macOS arm64. Bun projects also need Node on PATH. Type checking requires TypeScript 7 in your project. Quality Kit pins its analysis tools and works offline after installation.

## Try 0.1.0 from source

Build a tarball from this repository. The following commands use pnpm and npm and do not require a registry release of Quality Kit.

```sh
git clone https://github.com/Anakonn/quality-kit.git
cd quality-kit
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
npm pack --ignore-scripts
```

In a TypeScript project, use the actual path of the tarball and choose one package manager. Keep your existing TypeScript 7 pin if you have one.

```sh
npm install --save-dev --save-exact /path/to/quality-kit-0.1.0.tgz typescript@7.1.2
pnpm add -D -E /path/to/quality-kit-0.1.0.tgz typescript@7.1.2
bun add --dev --exact /path/to/quality-kit-0.1.0.tgz typescript@7.1.2
```

Run the installed executable from that project.

```sh
./node_modules/.bin/quality-kit doctor
./node_modules/.bin/quality-kit check
./node_modules/.bin/quality-kit check --json --max-warnings 0 > quality-report.json
```

For an isolated example, run `node scripts/smoke.mjs npm` from the built repository. Substitute `pnpm` or `bun` to test another manager. This packs the CLI, verifies the file list, installs a new library project and runs all eight checks.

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

## Operating boundaries

- The only writing modes are `init --write` and `format --write`. The latter can update a subset before failing. Inspect `changedFiles` and your version-control diff.
- The analyzer creates temporary working directories for each run and removes them on exit. It does not download rules, install updates, send source code or collect telemetry. The CLI never dispatches project scripts.
- Install dependencies you trust. TypeScript itself comes from the inspected project. Run untrusted changes in an isolated CI job without credentials. Review local rule messages and paths before sharing reports.
- Version 0.1 targets JavaScript and TypeScript source files. Keep framework checks, tests, generated-code verification and deployment checks in your own pipeline.

## Development

```sh
pnpm test
pnpm run lint
pnpm run quality
node scripts/smoke.mjs npm
```

CI exercises the supported Node and OS combinations and runs the Linux test suite in a network namespace with networking disabled. See [dependency notices](./NOTICE.md).
