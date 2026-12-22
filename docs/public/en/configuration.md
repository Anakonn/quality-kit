---
title: "Choose a preset and declare entry files"
description: "Tell Quality Kit which files start your application and which support tests."
sidebar:
  group: quality-kit
  label: "Configuration"
  order: 20
tags: ["configuration","Fallow"]
draft: false
---

## Pick a starting point

- `base` looks for files such as `src/index.ts` and `index.js`.
- `library` reads source entries from the package manifest. If you export compiled files, specify the original source with `entry`.
- `cloudflare-worker` uses `src/index.ts`. Generate the environment types before checking a Worker.

Preview the settings, then create a new file if the preset fits.

~~~sh
npx quality-kit init --preset base
npx quality-kit init --preset base --write
~~~

## Match the project layout

If your app starts at `src/server.ts`, edit `quality.config.ts` as follows. Refer only to files that exist in your project.

~~~ts
import { defineConfig } from 'quality-kit';

export default defineConfig({
  schemaVersion: 1,
  preset: 'base',
  entry: ['src/server.ts'],
  supportEntry: ['tests/**/*.test.ts', 'scripts/**/*.ts'],
  lint: { typeAware: true }
});
~~~

The configuration accepts literal values. Environment lookups and function calls inside the settings are rejected. Arrays replace the preset lists. If both JSON and TypeScript settings exist, name one with `--config`.

## Confirm the selection

Run `npx quality-kit doctor` and review runtime and support entries. Then run `npx quality-kit dead-code`. If the compiler still reports a file you ignored, check the TypeScript project scope. The compiler checks the whole selected project.

[Understand the report](reports.md)
