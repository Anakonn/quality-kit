---
title: "Run your first Quality Kit check"
description: "Check the setup and run the analysis without editing your files."
sidebar:
  group: quality-kit
  label: "Install and check"
  order: 10
tags: ["TypeScript","Quality Kit"]
draft: false
---

## Prepare a TypeScript project

Start with one package containing a `tsconfig.json` and an entry file such as `src/index.ts`. Use Node.js 24 or 26 on Linux x64 or macOS arm64. A Bun project also needs Node.js. If you already use TypeScript 7, leave `typescript@7` out of the install command.

~~~sh
npm install --save-dev --save-exact quality-kit@0.2.0 typescript@7
~~~

If no project script calls Quality Kit yet, add `"quality": "quality-kit check"` to `scripts` in `package.json`. This tells the unused dependency check that the project uses the CLI.

~~~sh
npx quality-kit doctor
npx quality-kit check
~~~

Quality Kit skips `.wtmp/`, `.generated/`, `.runtime/` and the project’s `artifacts/packages/` directory when looking for sources. Keep only disposable diagnostics in `.wtmp/` and add `/.wtmp/` to the root `.gitignore`. Save reports needed by later steps as separate artifacts.

## Read the first run

`doctor` lists the tools, enabled checks and entry files. Check that the list includes the code your app actually runs. [Choose a preset](configuration.md) if it does not.

`check` checks formatting, lint, types, unused code, duplication, complexity and import cycles. The local rules check is skipped until you add rules. If a check fails, use the file and position in its first finding to narrow the problem.

If the project uses an Elysia server or Drizzle with PostgreSQL, use [API and database checks](standards.md) to identify the extra modules and prepare a production PR.

## Recheck one issue

~~~sh
npx quality-kit lint
npx quality-kit typecheck
npx quality-kit check
~~~

Run the full check after the individual check passes. Keep your tests and framework checks in place. See [reports and failures](reports.md) before adding a warning limit.
