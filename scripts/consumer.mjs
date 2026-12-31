import { strict as assert } from 'node:assert';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const onlyStandards = {
  schemaVersion: 1,
  format: false,
  lint: false,
  typecheck: false,
  deadCode: false,
  duplication: false,
  complexity: false,
  architecture: false
};

export function write(root, name, content) {
  const path = join(root, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
}

export function checked(cwd, bin, code, ...args) {
  const r = spawnSync(bin, [...args, '--json'], { cwd, encoding: 'utf8', timeout: 60000 });
  assert.ifError(r.error);
  assert.equal(r.status, code, r.stdout + '\n' + r.stderr);
  const data = JSON.parse(r.stdout);
  if (args[0] === 'check') assert.equal(data.exitCode, code);
  return data;
}

export function baseline(cwd) {
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'commit.gpgsign=false',
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'core.hooksPath=/dev/null',
        ...args
      ],
      { cwd, encoding: 'utf8' }
    ).trim();
  git('init', '-q', '-b', 'prod');
  git('add', 'drizzle');
  git('commit', '-qm', 'production fixture');
}

export function frameworks(root, bin, version) {
  const call = (...args) => checked(root, bin, ...args);
  const put = (name, content) => write(root, name, content);
  put(
    'quality.config.ts',
    "import {defineConfig} from 'quality-kit'; export default defineConfig(" +
      JSON.stringify(onlyStandards) +
      ')'
  );
  put(
    'src/app.ts',
    "import {Elysia} from 'elysia'; import {users} from './routes/users'; export const app=new Elysia().use(users)"
  );
  const route =
    "import {Elysia} from 'elysia'; export const users=new Elysia().get('/',()=>({ok:true})";
  const file = 'src/routes/users/index.ts';
  put(file, route + ',{response:OK})');
  const table = 'src/libs/db/schema/users.ts';
  const schema =
    "import {pgTable,uuid} from 'drizzle-orm/pg-core'; export const users=pgTable('users',{id:uuid(";
  put(table, schema + "'id')})");
  const folder = 'drizzle/20261101000000_init/';
  put(folder + 'snapshot.json', {
    type: 'base',
    version: '10',
    id: 'users',
    prevIds: ['00000000-0000-0000-0000-000000000000'],
    dialect: 'postgres',
    ddl: []
  });
  put(folder + 'migration.sql', 'CREATE TABLE users (id uuid);');
  baseline(root);
  const { detected } = call(0, 'guide');
  assert.deepEqual(detected, { elysia: ['.'], drizzle: ['.'], migration: ['drizzle'] });
  assert.match(call(0, 'guide', 'elysia', 'structure').content, /src\/[\s\S]*\bapp\.ts\b/);
  assert.equal(call(0, 'guide', 'MIG003').version, version);
  for (const args of [[], ['--release']]) {
    const report = call(0, 'check', ...args);
    assert.deepEqual(
      report.checks.filter((c) => c.status === 'passed').map((c) => c.name),
      ['elysia', 'drizzle', 'migration']
    );
  }
  put(file, route + ')');
  put(table, schema + ')})');
  put(folder + 'migration.sql', 'SELECT 1;');
  const failures = call(1, 'check', '--release')
    .diagnostics.map((d) => d.ruleId)
    .sort();
  assert.deepEqual(failures, ['DRZ002', 'ELY005', 'MIG003']);
}
