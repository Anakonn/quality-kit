---
title: "Check Elysia APIs and Drizzle migrations"
description: "Find the rules for a feature, follow a diagnosis and compare a release with production."
sidebar:
  group: quality-kit
  label: "API and database checks"
  order: 25
tags: ["Elysia","Drizzle","PostgreSQL"]
draft: false
---

## Find the active checks

Run the CLI installed in your project. These checks inspect files offline. They never start an application, connect to a database or apply migrations.

~~~sh
npx quality-kit guide
npx quality-kit guide elysia structure
npx quality-kit guide drizzle transaction
npx quality-kit check --json
~~~

The first command shows detected roots. A named guide works outside a project and needs no configuration. To investigate a finding such as `ELY005`, run `npx quality-kit guide ELY005`. Add `--json` for examples, scope and a suggested fix.

| Module | What activates it | What to review |
| --- | --- | --- |
| `elysia` | An Elysia instance in application code | Keep `src/index.ts` for the runtime and `src/app.ts` for assembly. Put controllers in `src/routes/<feature>/index.ts`. Call services with plain inputs. |
| `drizzle` | A PostgreSQL adapter or schema import | Give columns explicit SQL names. Use camelCase in TypeScript, snake_case in SQL, time zones for instants and an explicit foreign key deletion policy. |
| `migration` | A managed Drizzle PostgreSQL output or recognized history | Keep generated SQL, snapshots and the journal together. Use `custom_` and explain custom SQL in its header. |

Eden clients, type imports and a dependency list alone do not activate server checks. A simple health controller needs no empty service or model. Additional files are fine. A service can use the DB directly. Import other features through their public service or model.

## Resolve a missing schema

If a route accepts a JSON body and returns a resource or an explicit conflict, describe the body and both responses. Elysia 1 takes the handler before the options. Elysia 2 takes the options first.

~~~ts
const options = {
  body: Create.Body,
  response: { 200: Create.User, 409: Create.Conflict }
};
~~~

Use a field list such as `t.Pick(UserSchema, ['id', 'name'])` or an independent API model. Check both request outcomes against the running app. The static analyzer cannot prove dynamic plugin behavior or the business meaning of a transaction.

## Set project roots when necessary

Use `modules` in the [project configuration](configuration.md) to describe a nonstandard layout. Roots are relative to the CLI project. Schema and migration directories are relative to each database root.

~~~json
{
  "schemaVersion": 1,
  "modules": {
    "elysia": { "roots": ["apps/api"] },
    "drizzle": { "roots": ["packages/db"], "schema": "src/tables", "migrations": "drizzle" }
  }
}
~~~

List every active root. A missing root or an attempt to turn off a mandatory rule fails configuration. For projects with separate TypeScript configurations run the CLI once per project with `--root`.

## Prepare a release

For ordinary changes run `npx quality-kit check`. Use Drizzle Kit to generate schema changes. To insert a backfill between two schema changes, generate a custom migration and write the SQL after two comments.

~~~sh
npx drizzle-kit generate --custom --name=custom_backfill
~~~

~~~sql
-- Purpose: populate display names on existing profiles
-- Order: after adding display_name, before making it required
UPDATE profiles SET display_name = name WHERE display_name IS NULL;
~~~

Run `npx drizzle-kit check`. Keep the applied history unchanged. Consolidate disposable development steps before a production PR, preserving the sequence required for data changes. Validate both an empty database and an upgrade with representative data.

~~~sh
npx quality-kit check --release --base origin/prod --json
~~~

A GitHub Actions PR targeting `prod` already enables release mode for `check`. Make the production commit available locally in CI. The CLI reads Git objects without fetching or switching branches. A missing required baseline gives [exit code 2](reports.md). Changes to published files and new ordering conflicts give exit code 1.
