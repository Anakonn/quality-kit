import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { baseline, checked, onlyStandards, write } from './consumer.mjs';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const versions = [
  { elysia: '1.4.34', 'drizzle-orm': '0.45.4', 'drizzle-kit': '0.31.11' },
  { elysia: '2.0.0-rc.13', 'drizzle-orm': '1.0.0-rc.6', 'drizzle-kit': '1.0.0-rc.6' }
];

function sample(root, versions) {
  const route = '({body})=>({id: body.id})';
  const schema = '{body:t.Object({id:t.String()}),response:{200:t.Object({id:t.String()})}}';
  const args = versions.elysia.startsWith('2.') ? [schema, route] : [route, schema];
  write(root, 'package.json', {
    name: 'quality-kit-compat',
    private: true,
    type: 'module',
    dependencies: versions
  });
  write(root, 'quality.config.json', onlyStandards);
  write(root, 'src/index.ts', "import {app} from './app.ts'; export default {fetch: app.fetch}");
  write(
    root,
    'src/app.ts',
    "import {Elysia} from 'elysia'; import {users} from './routes/users/index.ts'; export const app=new Elysia().use(users)"
  );
  write(
    root,
    'src/routes/users/index.ts',
    "import { Elysia, t } from 'elysia'; export const users = new Elysia().post('/users'," +
      args.join(',') +
      ')'
  );
  write(
    root,
    'src/libs/db/schema/users.ts',
    "import {pgTable,uuid,timestamp} from 'drizzle-orm/pg-core'; export const users = pgTable('users',{id:uuid('id').primaryKey(), createdAt:timestamp('created_at',{withTimezone:true}).defaultNow().notNull()})"
  );
  write(
    root,
    'drizzle.config.ts',
    "import {defineConfig} from 'drizzle-kit'; export default defineConfig({schema:'./src/libs/db/schema/*.ts', dialect:'postgresql', out:'./drizzle'})"
  );
  write(
    root,
    'requests.mjs',
    [
      "import { strict as assert } from 'node:assert'",
      "import { app } from './src/app.ts'",
      "const post=data=>app.handle(new Request('http://localhost/users',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}))",
      "const good=await post({id:'ok'})",
      'assert.equal(good.status,200)',
      "assert.deepEqual(await good.json(),{id:'ok'})",
      'assert.equal((await post({})).status,422)'
    ].join('\n')
  );
}

async function verify(root, versions) {
  const run = (bin, ...args) =>
    execFileSync(bin, args, { cwd: root, stdio: 'inherit', timeout: 180000 });
  const modern = versions['drizzle-kit'].startsWith('1.');
  const kit = (...args) =>
    run(
      join(root, 'node_modules/.bin/drizzle-kit'),
      ...args,
      ...(modern ? ['--output', 'json'] : [])
    );
  sample(root, versions);
  run('npm', 'install', '--ignore-scripts', '--no-fund', '--no-audit');
  run(process.execPath, 'requests.mjs');
  kit('generate', '--name=init');
  kit('check');
  const first = checked(root, cli, 0, 'check');
  assert.deepEqual(
    first.checks.filter((c) => c.status === 'passed').map((c) => c.name),
    ['elysia', 'drizzle', 'migration']
  );
  baseline(root);
  // Directory-based Drizzle Kit names have second precision.
  if (modern) await delay(1010 - (Date.now() % 1000));
  kit('generate', '--custom', '--name=custom_seed');
  const entry = readdirSync(join(root, 'drizzle')).find((f) => f.includes('custom_seed'));
  assert.ok(entry);
  const sql = 'drizzle/' + entry + (modern ? '/migration.sql' : '');
  const violation = checked(root, cli, 1, 'check');
  assert.ok(violation.diagnostics.some((d) => d.ruleId === 'MIG002'));
  write(
    root,
    sql,
    "-- Purpose: seed a test row\n-- Order: after users\nINSERT INTO users (id) VALUES ('00000000-0000-0000-0000-000000000001');\n"
  );
  kit('check');
  checked(root, cli, 0, 'check', '--release');
  console.log(
    versions,
    'HTTP 200/422, generated SQL, custom migration, official check and release passed'
  );
}

for (const set of versions) {
  const root = mkdtempSync(join(tmpdir(), 'quality-compat-'));
  try {
    await verify(root, set);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
