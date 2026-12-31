# Drizzle · PostgreSQL

## schema
Declare pgTable and column names explicitly. Keep TypeScript properties camelCase
and SQL names snake_case. By default use src/libs/db/schema/ under the package root.
Use modules.drizzle.schema to locate an independent schema package's declarations.

    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'restrict' })

Choose delete behavior based on ownership. CASCADE fits dependent rows, RESTRICT
protects referenced rows, and SET NULL requires nullable targets. Decide explicitly
when using NO ACTION or SET DEFAULT. Drizzle schema management can coexist with a
different SQL client. Run quality-kit check and the project's schema tests.

https://orm.drizzle.team/docs/sql-schema-declaration
https://orm.drizzle.team/docs/indexes-constraints

## datetime
Store instants in timestamptz. For example use
createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull().
Use a database default for created_at and updated_at if present. Choose an update hook,
trigger or application write based on the write paths. Date-only values use date,
wall clocks use time, and recurring local events may need a separate IANA zone.
Prefer UTC ISO 8601 timestamps on the wire.

https://www.postgresql.org/docs/current/datatype-datetime.html

## indexes
Keep PostgreSQL identifiers within 63 bytes on default builds. Use snake_case and
consider _pk, _fk, _uq, _uidx, _idx, _ck or _trg suffixes. Generated names are fine
when compliant. Compare predicates, order, uniqueness, expressions and access methods
before removing a duplicate. Check foreign key query plans. A suitable existing index
can be sufficient. An index per foreign key is not required.

https://www.postgresql.org/docs/current/indexes-multicolumn.html

## transaction
Let the service coordinating an atomic operation start the transaction and pass tx
to every participating service or repository. Keep unrelated network calls outside.

    await db.transaction(async tx => {
      const team = await createTeam(tx, input)
      await addOwner(tx, team.id, userId)
    })

Test a failure after the first write and verify that both changes roll back.
Use nested transactions for real savepoint boundaries. These are runtime obligations.

https://orm.drizzle.team/docs/transactions
