import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { fixture, off } from './helpers.mjs';

const zero = '00000000-0000-0000-0000-000000000000';
const sql = 'CREATE TABLE users (id integer);\n';
const seed =
  '-- Purpose: initialize test user\n-- Order: after users\nINSERT INTO users VALUES (1);\n';

function setup(t) {
  const p = fixture(t);
  p.config(off);
  function git(...args) {
    return execFileSync(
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
      { cwd: p.root, encoding: 'utf8' }
    ).trim();
  }
  function freeze() {
    git('init', '-q', '-b', 'prod');
    git('add', '.');
    git('commit', '-qm', 'production snapshot');
    return git('rev-parse', 'HEAD');
  }
  function step(tag, id, parent = zero, content = sql, root = 'drizzle') {
    const path = root + '/' + tag;
    const data =
      content === sql ? { type: 'base', ddl: [{ name: 'users' }] } : { type: 'diff', deltas: [] };
    p.put(path + '/snapshot.json', {
      id,
      prevIds: [parent],
      dialect: 'postgres',
      version: '10',
      ...data
    });
    p.put(path + '/migration.sql', content);
    return path;
  }
  function issues(id, ...args) {
    const report = p.run(1, 'check', ...args);
    assert.ok(
      report.diagnostics.some((d) => d.ruleId === id),
      JSON.stringify(report.diagnostics)
    );
    return report.diagnostics;
  }
  return { ...p, freeze, git, step, issues };
}

function simple(t) {
  const p = setup(t);
  const first = p.step('20261201000000_init', 'users');
  return { ...p, first };
}

test('M01–M04: generated directories, Korean and English custom headers, empty stubs, orphan snapshot', (t) => {
  const p = simple(t);
  const second = p.step('20261201000001_custom_seed', 'seed', 'users', seed);
  const file = second + '/migration.sql';
  p.run(0, 'check');
  p.put(
    file,
    '-- 목적\n-- 초기 자료\n-- 선행 조건\n-- 사용자 존재\n-- 실행 순서\n-- 사용자 생성 후\nSELECT 1;'
  );
  p.run(0, 'check');
  p.put(file, '/* Purpose: seed data\n * Execution order: after users */\nSELECT 1;');
  p.run(0, 'check');
  for (const invalid of [
    '-- Purpose:\n-- Order: after users\nSELECT 1;',
    'SELECT 1;\n' + seed,
    '-- Custom SQL migration file, put your code below! --\n'
  ]) {
    p.put(file, invalid);
    p.issues('MIG002');
  }
  p.put(file, seed);
  renameSync(join(p.root, second), join(p.root, 'drizzle/20261201000001_seed'));
  p.issues('MIG002');
  rmSync(join(p.root, p.first, 'migration.sql'));
  p.issues('MIG001');
});

test('M05/M09/M10: allow dev consolidation, new multi-step data migrations and pinned prod SHA without mutating git', (t) => {
  const p = simple(t);
  const sha = p.freeze();
  const first = p.step('20261201000002_custom_seed', 'seed', 'users', seed);
  const second = p.step('20261201000003_custom_more', 'more', 'seed', seed);
  const before = p.git('status', '--porcelain');
  const release = p.run(0, 'check', '--release');
  assert.ok(release.checks.at(-1).details.includes('Release base: ' + sha));
  assert.equal(p.git('status', '--porcelain'), before);
  assert.equal(p.git('rev-parse', 'HEAD'), sha);
  for (const path of [first, second]) rmSync(join(p.root, path), { recursive: true });
  p.step('20261201000004_custom_all', 'all', 'users', seed);
  p.run(0, 'check', '--release', '--base', sha);
});

test('M06–M08: compare SQL and snapshot bytes, including deleted history and a changed dialect', (t) => {
  const p = simple(t);
  p.freeze();
  p.put(p.first + '/migration.sql', sql + '-- edited\n');
  p.run(0, 'check');
  p.issues('MIG003', '--release');
  p.put(p.first + '/migration.sql', sql);
  const path = p.first + '/snapshot.json';
  p.put(path, p.read(path) + '\n');
  assert.equal(p.issues('MIG003', '--release')[0].location.path, path);
  p.put(path, { dialect: 'sqlite' });
  p.issues('MIG003', '--release');
  rmSync(join(p.root, 'drizzle'), { recursive: true });
  const errors = p.issues('MIG003', '--release');
  assert.equal(errors.length, 2);
});

test('M11: reject backdating, collisions, unrelated parents and duplicate identities', (t) => {
  const p = simple(t);
  p.freeze();
  p.step('20261101000000_earlier', 'before');
  p.issues('MIG004', '--release');
  p.step('20261201000000_conflict', 'before', 'missing');
  const found = p.issues('MIG001', '--release');
  assert.ok(found.some((d) => d.message.includes('repeated snapshot')));
  assert.ok(found.some((d) => d.message.includes('prefix')));
});

test('M12/M13: missing ref is a tool failure only for managed history, invalid modes are rejected', (t) => {
  const p = setup(t);
  p.config({ ...off, format: {} });
  p.run(0, 'check', '--release');
  p.config(off);
  p.step('0000_create', 'create');
  assert.equal(p.run(2, 'check', '--release').failures[0].code, 'NO_INPUT');
  assert.equal(p.run(2, 'check', '--base', 'prod').failures[0].code, 'USAGE');
  assert.equal(p.run(2, 'doctor', '--release').failures[0].code, 'USAGE');
  p.freeze();
  assert.equal(p.run(2, 'check', '--release', '--base', 'bad~1').failures[0].code, 'CONFIG');
  p.config({ ...off, modules: { migration: { base: 'other' } } });
  p.run(2, 'check', '--release');
  p.run(0, 'check', '--release', '--base', 'prod');
});

function v7(p, count) {
  const entries = [];
  const steps = [
    ['0000_init', sql],
    ['0001_custom_seed', seed]
  ];
  for (const [idx, [tag, text]] of steps.slice(0, count).entries()) {
    const prefix = tag.split('_')[0];
    p.put('db/' + tag + '.sql', text);
    p.put('db/meta/' + prefix + '_snapshot.json', {
      id: tag,
      prevId: idx === 0 ? zero : steps[idx - 1][0],
      version: '7',
      dialect: 'postgresql',
      tables: { users: {} }
    });
    entries.push({ idx, tag, version: '7', when: 5000 + idx, breakpoints: true });
  }
  const journal = { dialect: 'postgresql', version: '7', entries };
  p.put('db/meta/_journal.json', journal);
  return journal;
}

test('v7 journal is append-only in release mode and indexed SQL must match snapshot pairs', (t) => {
  const p = setup(t);
  v7(p, 1);
  p.freeze();
  const journal = v7(p, 2);
  p.run(0, 'check', '--release');
  journal.entries[0].when--;
  p.put('db/meta/_journal.json', journal);
  p.run(0, 'check');
  p.issues('MIG003', '--release');
  p.put('db/0002_orphan.sql', sql);
  p.issues('MIG001');
  p.put('db/meta/_journal.json', '{');
  p.issues('MIG001');
});

test('A prod pull request invokes release checks, dev does not. Scope is relative to --root', (t) => {
  const p = setup(t);
  const root = 'packages/core';
  p.put(root + '/quality.config.json', { schemaVersion: 1, ...off });
  const dir = p.step('001_create', 'one', zero, sql, root + '/db');
  p.step('002_other', 'two', zero, sql, 'other/db');
  p.freeze();
  p.put('other/db/002_other/migration.sql', sql + '-- changed\n');
  p.run(0, 'check', '--root', root, '--release');
  p.put(dir + '/migration.sql', sql + '-- changed\n');
  const runFor = (base) =>
    execFileSync(
      process.execPath,
      [
        fileURLToPath(new URL('../dist/cli.js', import.meta.url)),
        'check',
        '--root',
        root,
        '--json'
      ],
      {
        cwd: p.root,
        env: { ...process.env, GITHUB_ACTIONS: 'true', GITHUB_BASE_REF: base },
        encoding: 'utf8'
      }
    );
  assert.equal(JSON.parse(runFor('dev')).exitCode, 0);
  assert.throws(
    () => runFor('prod'),
    (err) => err.status === 1 && JSON.parse(err.stdout).diagnostics[0].ruleId === 'MIG003'
  );
});

test('config is never executed, PostgreSQL history errs on unknown formats and malformed snapshots', (t) => {
  const p = setup(t);
  p.put(
    'drizzle.config.ts',
    "throw Error('never execute'); export default defineConfig({dialect:'postgresql', out: process.env.MIGRATIONS})"
  );
  assert.equal(p.run(2, 'check').failures[0].code, 'CONFIG');
  p.config({ ...off, modules: { drizzle: { migrations: 'db' } } });
  const path = p.step('0000_init', 'one', zero, sql, 'db') + '/snapshot.json';
  p.run(0, 'check');
  p.put(path, { version: '99', dialect: 'postgres' });
  p.run(2, 'check');
  p.put(path, '{');
  p.issues('MIG001');
});

test('SQL from other tools and SQLite journals never activate PostgreSQL history checks', (t) => {
  const p = setup(t);
  p.config({ ...off, format: {} });
  p.put('prisma/migrations/20261212000000_init/migration.sql', 'CREATE TABLE a (id int)');
  p.put('sqlite/drizzle/0001_init.sql', 'CREATE TABLE a (id int)');
  p.put('sqlite/drizzle/meta/_journal.json', { dialect: 'sqlite', entries: [] });
  assert.equal(p.run(0, 'check', '--release').checks.length, 8);
  p.freeze();
  assert.equal(p.run(0, 'check', '--release').checks.length, 8);
});

test('A missing release baseline still reports ordinary findings and release mode', (t) => {
  const p = setup(t);
  p.step('0000_custom_seed', 'one', zero, 'SELECT 1;');
  const report = p.run(2, 'check', '--release');
  assert.equal(report.mode, 'release');
  assert.equal(report.failures[0].check, 'migration');
  assert.equal(report.diagnostics[0].ruleId, 'MIG002');
  assert.equal(p.run(1, 'check').mode, 'default');
});
