---
title: "Diagnose a failed check in CI"
description: "Interpret exit codes and resolve a command reported as an unused dependency."
sidebar:
  group: quality-kit
  label: "Reports and failures"
  order: 30
tags: ["CI","JSON","dead-code"]
draft: false
---

## Capture a report

The following local report can be deleted at any time. In CI, save required results directly to your artifact directory.

~~~sh
mkdir -p .wtmp
npx quality-kit check --json --max-warnings 0 > .wtmp/quality-report.json
~~~

Read `ruleId`, `severity` and `location`. Related locations can reveal both copies of a duplicate or the files in a cycle. Review paths and rule messages before sharing the report.

- **0** means the run met your policy.
- **1** means a rule failed or the total number of warnings exceeded the limit.
- **2** means there is a configuration, tool or input error. Run `doctor` first.
- **130** means the process was interrupted. Repeat the check.

## A command is reported as unused

A tool you only invoke from your terminal may have no visible reference in the project. For example, if you installed `@anakonn/docs-cli`, add its actual task to the package scripts and run it.

~~~sh
npm pkg set "scripts.docs:check=docs-kit check --all --max-warnings 0"
npm run docs:check
npx quality-kit dead-code
~~~

Use this example in a project already configured for Docs Kit. Check for an existing script with the same name before making the change. Remove a dependency if nothing uses it.

## Check before changing files

Run `npx quality-kit format` to see formatting issues. Use `npx quality-kit format --write` only when you want edits. Review the diff even if the command failed partway through. Rerun [the full check](index.md) before merging.
