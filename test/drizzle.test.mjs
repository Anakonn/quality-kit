import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { fixture, off } from './helpers.mjs';

function database(t) {
  const p = fixture(t);
  p.config(off);
  const imports =
    "import { pgTable as table, uuid, text, varchar, timestamp, date, time, foreignKey, primaryKey, index, uniqueIndex, pgSchema, pgEnum } from 'drizzle-orm/pg-core';\n";
  const schema = (source) => p.put('src/libs/db/schema/users.ts', imports + source);
  const users = (fields, extras = '') =>
    schema("export const users = table('users',{" + fields + '}, t=>[' + extras + '])');
  const check = (...ids) => {
    const { diagnostics } = p.run(ids.length ? 1 : 0, 'check');
    assert.deepEqual(
      diagnostics.map((d) => d.ruleId).sort(),
      ids.sort(),
      JSON.stringify(diagnostics)
    );
    return diagnostics;
  };
  return { ...p, schema, users, check };
}

test('D01–D03: explicit SQL names for builders, enum and table callbacks, camelCase properties', (t) => {
  const p = database(t);
  p.users("displayName: varchar('display_name',{length:100}), roleId:uuid('role_id')");
  p.check();
  p.users("id:uuid().primaryKey(), name:varchar({length:32}), user_name:text('userName')");
  p.check('DRZ002', 'DRZ002', 'DRZ002', 'DRZ002');
  p.schema(
    "const role=pgEnum('role', ['a','b']); const auth=pgSchema('auth'); export const a=auth.table('UserRoles',{role:role()})"
  );
  p.check('DRZ002', 'DRZ002');
  p.schema(
    "export const records=table('activity_log', c=>({firstSeen:c.timestamp('first_seen'), type:c.text()}))"
  );
  p.check('DRZ002');
  p.users("id:uuid('id')", "index('BadName').on(t.id)");
  p.check('DRZ002');
});

test('D04–D07: instants, calendar dates and initial DB defaults, no inferred trigger requirement', (t) => {
  const p = database(t);
  p.users(
    "birthday:date('birthday'), starts:time('starts'), localTime:timestamp('local_time'), scheduledAt:timestamp('scheduled_at',{withTimezone:true}), updatedAt:timestamp('updated_at',{withTimezone:true}).defaultNow()"
  );
  p.check();
  p.users(
    "createdAt:timestamp('created_at').notNull(), endsAt:timestamp('ends_at',{withTimezone:false})"
  );
  p.check('DRZ003', 'DRZ003', 'DRZ004');
  p.users(
    "updatedAt:timestamp('updated_at',{withTimezone:true}).$defaultFn(()=>new Date()).$onUpdate(()=>new Date())"
  );
  p.check('DRZ004');
  p.users("createdAt:timestamp('created_at',{withTimezone:true}).default(sqlNow)");
  p.check();
});

test('D08/D09/D12: enforce explicit inline and composite FK policy, including table PKs, without requiring an index', (t) => {
  const p = database(t);
  p.users(
    "orgId:uuid('org_id').references(()=>org.id,{onDelete:'set null'}), owner:uuid('owner').notNull().references(()=>users.id,{onDelete:'restrict'})"
  );
  p.check();
  p.users(
    "orgId:uuid('org_id').references(()=>org.id).notNull(), owner:uuid('owner').notNull().references(()=>users.id,{onDelete:'set null'})"
  );
  p.check('DRZ005', 'DRZ005');
  const fk =
    'foreignKey({columns:[t.orgId,t.userId],foreignColumns:[members.orgId,members.userId]})';
  const fields = "orgId:uuid('org_id'), userId:uuid('user_id')";
  p.users(fields, fk);
  p.check('DRZ005');
  p.users(fields, fk + ".onDelete('set null'),primaryKey({columns:[t.userId]})");
  p.check('DRZ005');
  p.users(fields, fk + ".onDelete('set null')");
  p.check();
});

test('D10/D11: only exact duplicates fail. Method, order, predicate and uniqueness are significant', (t) => {
  const p = database(t);
  const fields = "orgId:uuid('org_id'), id:uuid('id')";
  const base = "index('users_org_idx').on(t.orgId)";
  p.users(
    fields,
    [
      base,
      'index().on(t.orgId,t.id)',
      'index().on(t.id,t.orgId)',
      'index().on(t.orgId.desc())',
      "index().using('hash',t.orgId)",
      'uniqueIndex().on(t.orgId)',
      'index().on(t.orgId).where(active)',
      'index().on(t.orgId).where(removed)'
    ].join(',')
  );
  p.check();
  p.users(fields, base + ",index('users_org_duplicate').using('btree', t.orgId)");
  assert.equal(p.check('DRZ006')[0].related.length, 1);
});

test('D13/D14: 63-byte boundary, shared fields via spreads, imports and type-only schema users', (t) => {
  const p = database(t);
  p.users("name:text('" + 'x'.repeat(63) + "')");
  p.check();
  p.users("name:text('" + 'x'.repeat(64) + "')");
  p.check('DRZ006');
  p.users("name:text('" + '한'.repeat(22) + "')");
  p.check('DRZ002', 'DRZ006');
  const helpers = 'src/libs/db/fields.ts';
  const start =
    "import {timestamp} from 'drizzle-orm/pg-core'; export const times={createdAt:timestamp(";
  p.put(helpers, start + "'created_at',{withTimezone:true}).defaultNow()}");
  p.schema("import {times} from '../fields.js'; export const users=table('users',{...times})");
  p.check();
  p.put(helpers, start + "'created_at')}");
  assert.equal(p.check('DRZ003', 'DRZ004')[0].location.path, helpers);
});

test('Named schema objects, factory returns and explicit undefined defaults are checked', (t) => {
  const p = database(t);
  p.schema(
    "const scope=pgSchema('OtherName'); export const tasks=scope.table('tasks', c=>{return {id:c.uuid(),createdAt:c.text('created_at').default(undefined)}})"
  );
  p.check('DRZ002', 'DRZ002', 'DRZ003', 'DRZ004');
  p.users("updatedAt:timestamp('updated_at',{withTimezone:undefined}).defaultNow()");
  p.check('DRZ003');
});
