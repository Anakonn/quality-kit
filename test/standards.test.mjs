import { strict as assert } from 'node:assert';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fixture, off } from './helpers.mjs';

function modules(t) {
  const p = fixture(t);
  p.config(off);
  function app(prefix = '') {
    p.put(
      prefix + 'src/index.ts',
      "import { app } from './app'; export default { fetch: app.fetch }"
    );
    p.put(
      prefix + 'src/app.ts',
      "import { Elysia as API } from 'elysia'; import { health } from './routes/health'; export const app = new API().use(health)"
    );
    p.put(
      prefix + 'src/routes/health/index.ts',
      "import { Elysia } from 'elysia'; export const health = new Elysia().get('/health', () => 'ok')"
    );
  }
  function guide(...args) {
    const result = p.call('guide', ...args, '--json');
    assert.equal(result.status, 0, result.stdout);
    return JSON.parse(result.stdout);
  }
  function detection() {
    return guide().detected;
  }
  return { ...p, app, guide, detection };
}

test('DET01–DET07: activate server and PostgreSQL independently of dependency lists, Eden, tests and raw SQL', (t) => {
  const p = modules(t);
  p.config({ ...off, format: { ignore: ['test/**'] } });
  p.put('package.json', { dependencies: { elysia: '1', 'drizzle-orm': '1' } });
  p.put('test/app.ts', "import Elysia from 'elysia'; new Elysia()");
  p.put(
    'src/eden.ts',
    "import type { Elysia } from 'elysia';\nimport { treaty } from '@elysiajs/eden';\n"
  );
  p.put('src/client.ts', "import { type PgTable } from 'drizzle-orm/pg-core';\n");
  p.put('src/other.ts', "import { sqliteTable } from 'drizzle-orm/sqlite-core';\n");
  p.put('drizzle.config.ts', "export default { dialect: 'sqlite' };\n");
  p.put('drizzle/001_init/snapshot.json', { dialect: 'sqlite' });
  p.put('src/queries.sql', 'SELECT 1');
  assert.deepEqual(p.detection(), { elysia: [], drizzle: [], migration: [] });
  assert.equal(p.run(0, 'check').checks.length, 8);
  p.config(off);
  p.put(
    'src/libs/db/schema/table.ts',
    "import { pgTable, text } from 'drizzle-orm/pg-core'; export const users = pgTable('users', {name:text('name')})"
  );
  assert.deepEqual(p.detection(), { elysia: [], drizzle: ['.'], migration: [] });
  p.run(0, 'check');
  p.app();
  assert.deepEqual(p.detection(), { elysia: ['.'], drizzle: ['.'], migration: [] });
  const { checks } = p.run(0, 'doctor');
  assert.deepEqual(
    checks.slice(-2).map((c) => c.name),
    ['elysia', 'drizzle']
  );
  p.run(0, 'check');
});

test('DET08–DET10: monorepo roots, custom schema path, unrelated client and non-bypassable standards', (t) => {
  const p = modules(t);
  for (const path of ['apps/api', 'apps/web', 'packages/db'])
    p.put(path + '/package.json', { name: path.split('/')[1] });
  p.app('apps/api/');
  p.put('apps/web/src/index.ts', "import type { Context } from 'elysia'");
  p.put(
    'packages/db/tables/user.ts',
    "import * as pg from 'drizzle-orm/pg-core'; pg.pgTable('users',{name:pg.text('name')})"
  );
  assert.deepEqual(p.detection(), {
    elysia: ['apps/api'],
    drizzle: ['packages/db'],
    migration: []
  });
  assert.equal(p.run(1, 'check').diagnostics[0].ruleId, 'DRZ001');
  p.config({
    ...off,
    modules: {
      elysia: { roots: ['apps/api'] },
      drizzle: { roots: ['packages/db'], schema: 'tables' }
    }
  });
  p.run(0, 'check');
  for (const modules of [
    { elysia: false },
    { elysia: { roots: ['apps/web'] } },
    { drizzle: { roots: ['apps/api'] } },
    { drizzle: { schema: '../tables' } },
    { elysia: { roots: [] } },
    { elysia: { ignore: ['**/*'] } },
    { migration: { disabled: true } },
    { drizzle: { DRZ002: false } }
  ]) {
    p.config({ ...off, modules });
    assert.equal(p.run(2, 'check').failures[0].code, 'CONFIG');
  }
  p.config({ ...off, ignore: ['**/*'], include: ['apps/web/**/*.ts'] });
  assert.equal(p.run(1, 'check').diagnostics[0].ruleId, 'DRZ001');
});

test('Project-free help, machine readable guides and all 16 rule IDs use the same remedies', (t) => {
  const p = modules(t);
  p.app();
  assert.deepEqual(p.detection().elysia, ['.']);
  const before = readdirSync(p.root, { recursive: true });
  const guide = p.guide();
  const ids = new Set();
  for (const [topic, parts] of Object.entries(guide.topics)) {
    const page = p.guide(topic);
    for (const part of parts) assert.ok(page.content.includes('## ' + part));
    for (const def of page.rules) {
      ids.add(def.id);
      assert.ok(def.suggestion && def.good && def.bad);
      assert.equal(def.guide, 'quality-kit guide ' + def.id);
      assert.deepEqual(p.guide(def.id).rules, [def]);
    }
  }
  assert.equal(ids.size, 16);
  assert.equal(p.guide('drizzle', 'migration').topic, 'migration');
  assert.equal(p.guide('api', 'pagination').rules.length, 0);
  assert.equal(p.call('guide', 'unknown').status, 2);
  assert.match(p.call('guide', 'elysia', 'structure').stdout, /src\/app.ts/);
  assert.deepEqual(readdirSync(p.root, { recursive: true }), before);
  p.put('quality.config.json', 'invalid');
  assert.equal(p.call('guide', 'MIG003').status, 0);
  assert.equal(p.call('guide').status, 2);
  assert.ok(!existsSync(join(p.root, 'drizzle')));
});

test('Diagnostics link to a guide, retain positions and respect the quality report exit codes', (t) => {
  const p = modules(t);
  p.app();
  p.put(
    'src/routes/health/index.ts',
    "import { Elysia } from 'elysia';\n// 한글\nexport const health = new Elysia().get('/health', () => ({ ok: true }))"
  );
  const finding = p.run(1, 'check').diagnostics[0];
  assert.equal(finding.location.line, 3);
  assert.equal(finding.ruleId, 'ELY005');
  assert.equal(finding.suggestion, p.guide('ELY005').rules[0].suggestion);
  const output = p.call('check', '--release').stdout;
  assert.match(output, /quality-kit guide ELY005/);
  assert.match(output, /quality-kit check --release/);
  p.put('src/app.ts', "import Elysia from 'elysia'; new Elysia(");
  assert.equal(p.run(2, 'check').failures[0].code, 'CONFIG');
});
