# Drizzle Kit · PostgreSQL migration history

## overview
Use the installed drizzle-kit generate command after schema edits and review the
generated SQL. Preserve generated snapshots and SQL. Use custom migrations for
handwritten changes. Keep the SQL and metadata together. Run drizzle-kit check in
the trusted project and quality-kit check for static validation. Quality Kit does
not execute the config, SQL or database client. Use a disposable database to test
that the history actually applies.

https://orm.drizzle.team/docs/drizzle-kit-generate
https://orm.drizzle.team/docs/drizzle-kit-check

## custom
Run drizzle-kit generate --custom --name=custom_backfill_owners.
Use a custom_ name after the generated prefix. Include purpose and order in the
leading SQL comments. Add prerequisites when necessary. English or Korean labels work.

    -- Purpose: derive owners from existing memberships
    -- Order: after memberships, before owner_id becomes required

    -- 목적
    -- 기존 멤버십으로 소유자를 채운다.
    -- 선행 조건
    -- 멤버십 테이블이 존재해야 한다.
    -- 실행 순서
    -- owner_id 필수 제약조건을 적용하기 전에 실행한다.

Verify the SQL and data on both an empty database and a representative upgrade.
File names and metadata cannot prove how SQL was authored.

https://orm.drizzle.team/docs/drizzle-kit-generate

## release
Start from the latest production history. Consolidate disposable unpublished dev
steps using generate against the production snapshots. Preserve the order of
backfills, functions, triggers and final constraints. Multiple steps are valid.
Rebuild only disposable development databases when needed. Never rewrite a migration
that has reached production or use direct schema push for a production upgrade.

Run quality-kit check --release with the production ref available locally. Use
--base <ref> to pin the baseline. The CLI never fetches or checks out a branch.
It compares files with Git, not a live database. Test a fresh install and a
production-like upgrade separately. Verify preserved data, final schema and retry
behavior before deployment.

https://orm.drizzle.team/docs/migrations
