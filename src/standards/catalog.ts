import type { ModuleName } from '../index.js';

function rule(
  topic: string,
  title: string,
  applies: string,
  suggestion: string,
  good: string,
  bad: string
) {
  return { topic, title, applies, suggestion, good, bad };
}

// One source for the guide, report remediation and per-rule help.
const rules = {
  ELY001: rule(
    'structure',
    'Elysia application structure',
    'Elysia server packages and feature controllers. Small features only need index.ts.',
    'Keep assembly in src/app.ts, the runtime in src/index.ts and routes in src/routes/<feature>/index.ts.',
    'src/routes/health/index.ts',
    'src/controllers/health.ts'
  ),
  ELY002: rule(
    'controller',
    'Direct data access in an HTTP controller or model',
    'Runtime references to a database client or repository in a controller or model.',
    'Pass plain values to a service. Keep database calls there or in a feature repository.',
    'return getUser(params.id)',
    'return db.select().from(users)'
  ),
  ELY003: rule(
    'service',
    'An entire HTTP context crosses the service boundary',
    'Services typed with an Elysia Context or passed the complete route context.',
    'Extract only the data the service needs.',
    'getUser(ctx.params.id)',
    'getUser(ctx)'
  ),
  ELY004: rule(
    'structure',
    'Feature boundary violation',
    'Cross-feature imports and runtime dependency cycles. Type imports do not create runtime cycles.',
    'Import the public service or model. Move genuinely shared code into libs.',
    "import { getUser } from '../user/service'",
    "import { query } from '../user/repository'"
  ),
  ELY005: rule(
    'model',
    'Incomplete API contract',
    'Statically identified JSON handlers, their inputs and explicit status responses. Mounted external handlers, streams and redirects have their own contracts.',
    'Declare the missing schema on the route or in an applicable guard.',
    'response: { 200: User, 404: NotFound }',
    'response: { 200: User } // handler also returns status(404, ...)'
  ),
  ELY006: rule(
    'model',
    'An unbounded database schema crosses the API boundary',
    'Direct use of table-derived schemas, including an open-ended omit.',
    'Select public fields explicitly or define an independent API model.',
    "t.Pick(UserSchema, ['id', 'name'])",
    'response: createSelectSchema(users)'
  ),
  DRZ001: rule(
    'schema',
    'Table outside the schema directory',
    'PostgreSQL table declarations in a server or independent schema package.',
    'Move table declarations to src/libs/db/schema/ or the configured schema location.',
    'src/libs/db/schema/users.ts',
    'src/routes/users/table.ts'
  ),
  DRZ002: rule(
    'schema',
    'Database name or mapping is not explicit',
    'Statically known PostgreSQL tables, columns and database object names.',
    'Use explicit snake_case DB names and camelCase column properties.',
    "userId: uuid('user_id')",
    'user_id: uuid()'
  ),
  DRZ003: rule(
    'datetime',
    'Absolute time without a time zone',
    'PostgreSQL *_at columns with a known date or time builder.',
    'Use timestamp with withTimezone: true for instants.',
    "timestamp('sent_at', { withTimezone: true })",
    "timestamp('sent_at')"
  ),
  DRZ004: rule(
    'datetime',
    'Missing database time default',
    'Standard created_at and updated_at columns, when present.',
    'Use defaultNow() or an explicit database default. A runtime hook alone is insufficient.',
    'timestamp(...).defaultNow()',
    'timestamp(...).$defaultFn(() => new Date())'
  ),
  DRZ005: rule(
    'schema',
    'Foreign key deletion policy',
    'PostgreSQL references and foreignKey declarations.',
    'Declare onDelete. SET NULL requires nullable target columns.',
    "references(() => users.id, { onDelete: 'restrict' })",
    'references(() => users.id)'
  ),
  DRZ006: rule(
    'indexes',
    'Database identifier or index conflict',
    'PostgreSQL identifiers and provably identical indexes on a single table.',
    'Keep names within 63 bytes and remove redundant indexes after comparing their complete definitions.',
    'index(...).on(t.ownerId), index(...).on(t.ownerId, t.id)',
    'index(...).on(t.id), index(...).on(t.id)'
  ),
  MIG001: rule(
    'overview',
    'Inconsistent migration artifacts',
    'Drizzle PostgreSQL SQL, snapshots and journal or parent relationships.',
    'Recover the missing artifacts or regenerate unpublished changes with Drizzle Kit. Do not hand-edit snapshots.',
    'migration.sql + snapshot.json',
    'migration.sql with a missing snapshot'
  ),
  MIG002: rule(
    'custom',
    'Incomplete custom migration',
    'Custom migration names, generated stubs and identifiable custom SQL.',
    'Name the migration custom_<purpose> and document purpose and execution order at the start of the SQL.',
    '-- Purpose: seed defaults\n-- Order: after users\nSELECT 1;',
    '-- TODO'
  ),
  MIG003: rule(
    'release',
    'Published migration history changed',
    'Release comparison of tracked SQL and snapshots plus existing journal entries.',
    'Restore the files from the production base. Append a new migration for further changes.',
    'Keep 001 and append 002',
    'Rewrite the SQL in 001'
  ),
  MIG004: rule(
    'release',
    'Conflicting migration order',
    'New migrations compared with the production base and each other.',
    'Regenerate unpublished changes after the latest production migration. Preserve data migration prerequisites.',
    'prod 001, 002 → dev 001, 002, 003',
    'prod 001, 003 → dev 001, 002, 003'
  )
};

export type RuleId = keyof typeof rules;

const modules = { ELY: 'elysia', DRZ: 'drizzle', MIG: 'migration' } as const;
export function definition(id: RuleId) {
  const module: ModuleName = modules[id.slice(0, 3) as keyof typeof modules];
  const mode = id === 'MIG003' || id === 'MIG004' ? 'release' : 'default';
  return { id, module, mode, ...rules[id], guide: 'quality-kit guide ' + id };
}
export function catalog() {
  return (Object.keys(rules) as RuleId[]).map(definition);
}
