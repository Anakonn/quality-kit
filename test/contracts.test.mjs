import { strict as assert } from 'node:assert';
import { existsSync, linkSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { defineConfig } from '../dist/index.js';
import pkg from '../package.json' with { type: 'json' };
import { fixture, off } from './helpers.mjs';

test('help, version, init previews, declarative TypeScript and exclusive creation', (t) => {
  const p = fixture(t, true);
  assert.match(p.call().stdout, /Usage/);
  assert.match(p.call('format', '--help').stdout, /--write/);
  assert.equal(p.call('--version').stdout, pkg.version + '\n');
  assert.deepEqual(defineConfig({ schemaVersion: 1 }), { schemaVersion: 1 });
  const proposed = p.call('init', '--preset', 'cloudflare-worker');
  assert.match(proposed.stdout, /cloudflare-worker/);
  assert.ok(!existsSync(join(p.root, 'quality.config.ts')));
  assert.equal(p.call('init', '--write', '--preset', 'cloudflare-worker').status, 0);
  assert.equal(p.read('quality.config.ts'), proposed.stdout);
  assert.equal(p.call('init', '--write').status, 2);
  assert.match(p.call('init').stdout, /Existing/);
  const doctor = p.run(0, 'doctor');
  assert.equal(doctor.preset, 'cloudflare-worker');
  assert.equal(doctor.checks.at(-1).status, 'skipped');
  assert.equal(p.run(0, 'format', '--check').checks[0].files, 2);
  p.config({ format: false });
  p.run(2, 'format');
  p.run(0, 'format', '--config', 'quality.config.ts');
});

test('usage and structured tool failures, including invalid flags', (t) => {
  const p = fixture(t);
  for (const args of [
    ['bad'],
    ['doctor', '--max-warnings', '1'],
    ['init'],
    ['--version'],
    ['check', '--max-warnings', '-1'],
    ['check', '--max-warnings', '1.1'],
    ['lint', '--config'],
    ['check', '--write'],
    ['format', '--check', '--write'],
    ['lint', '--json'],
    ['check', 'lint'],
    ['check', '--root', '.', '--root', '.'],
    ['check', '--fix']
  ]) {
    const report = p.run(2, ...args);
    assert.equal(report.failures[0].code, 'USAGE');
    assert.deepEqual(report.checks, []);
  }
  assert.equal(p.run(2, 'check', '--config', 'absent.json').failures[0].code, 'NO_INPUT');
  assert.equal(p.run(2, 'typecheck').failures[0].code, 'NO_INPUT');
  p.put('tsconfig.json', { include: ['src'] });
  assert.equal(p.run(2, 'typecheck').failures[0].code, 'MISSING_ENGINE');
  p.put('node_modules/typescript/package.json', { name: 'typescript', version: '6.0.0' });
  assert.equal(p.run(2, 'typecheck').failures[0].code, 'ENGINE_VERSION');
  assert.equal(p.run(2, 'rules').failures[0].code, 'CONFIG');
  p.config(off);
  const report = p.run(2, 'check');
  assert.ok(report.checks.every((c) => c.status === 'skipped'));
  assert.equal(report.failures[0].code, 'NO_INPUT');
  p.config({ include: ['nothing/**'] });
  p.run(2, 'format');
});

test('no evaluation, duplicate keys, unsupported settings and path escapes fail before analysis', (t) => {
  const p = fixture(t);
  const wrap = (body) =>
    "import {defineConfig} from 'quality-kit'; export default defineConfig(" + body + ');';
  for (const body of [
    '{schemaVersion:1,...{}}',
    '{schemaVersion:1, rules:[process.env.X]}',
    '{schemaVersion:1,["lint"]:false}',
    '{schemaVersion:1,schemaVersion:1}',
    '{schemaVersion:1,"l\\u0069nt":true,lint:false}',
    '{schemaVersion:1,preset:process.exit(0)}',
    '{schemaVersion:1,lint:()=>false}',
    '{schemaVersion:1,lint:null}'
  ]) {
    p.put('quality.config.ts', wrap(body));
    const r = p.run(2, 'format');
    assert.equal(r.failures[0].code, 'CONFIG');
    assert.deepEqual(r.checks, []);
  }
  p.put(
    'quality.config.ts',
    "import {writeFileSync} from 'node:fs';writeFileSync('executed','bad');" +
      wrap('{schemaVersion:1}')
  );
  p.run(2, 'format');
  assert.ok(!existsSync(join(p.root, 'executed')));
  p.put('quality.config.ts', wrap('{schemaVersion:1, /* comments */ lint:false,}'));
  p.run(0, 'format', '--config', 'quality.config.ts', '--write');
  const allow = (...packages) => ({
    schemaVersion: 1,
    deadCode: {
      devDependencyAllowlist: packages.map((name, i) => ({ package: name, reason: 'test ' + i }))
    }
  });
  for (const config of [
    '{"schemaVersion":1,"schemaVersion":1}',
    {},
    { schemaVersion: 2 },
    { schemaVersion: 1, x: true },
    { schemaVersion: 1, include: [] },
    { schemaVersion: 1, entry: ['!src'] },
    { schemaVersion: 1, ignore: ['../other'] },
    { schemaVersion: 1, include: ['/abs'] },
    { schemaVersion: 1, lint: { typeAware: true }, typecheck: false },
    { schemaVersion: 1, duplication: { threshold: 101 } },
    allow('bad*'),
    allow('a', 'a'),
    { schemaVersion: 1, deadCode: { devDependencyAllowlist: [{ package: 'a', reason: ' ' }] } }
  ]) {
    p.put('config.json', config);
    assert.equal(p.run(2, 'check', '--config', 'config.json').failures[0].code, 'CONFIG');
  }
  p.run(2, 'format', '--config', '../escape.ts');
  symlinkSync(join(p.root, 'config.json'), join(p.root, 'outside.json'));
  p.run(2, 'format', '--config', 'outside.json');
});

test('format ignores are explicit, idempotent and independent of VCS, links and ambient settings', (t) => {
  const p = fixture(t);
  p.config({ format: { ignore: ['src/skip.ts'] }, ignore: ['**/ignored.ts'] });
  const ugly = 'const text="keep";';
  p.put('src/main.ts', ugly);
  p.put('.gitignore', 'src/main.ts\n');
  p.put('.oxfmtrc.json', { singleQuote: false });
  p.put('.editorconfig', 'root = true\n[*]\nindent_style = tab\n');
  for (const file of [
    'src/skip.ts',
    'src/ignored.ts',
    'src/node_modules/a.ts',
    'dist/a.ts',
    'foo/tmp/a.ts',
    '.wtmp/a.ts',
    'foo/.wtmp/a.ts',
    'src/.generated/api.ts',
    '.runtime/session.ts',
    'artifacts/packages/index.ts',
    'coverage/a.ts'
  ])
    p.put(file, ugly);
  symlinkSync(join(p.root, 'dist'), join(p.root, 'src/link'), 'dir');
  const first = p.run(1, 'format');
  assert.equal(first.checks[0].files, 2);
  assert.deepEqual(first.changedFiles, []);
  assert.equal(p.read('src/main.ts'), ugly);
  assert.deepEqual(p.run(0, 'format', '--write').changedFiles, ['src/main.ts']);
  assert.equal(p.read('src/main.ts'), "const text = 'keep';\n");
  assert.equal(p.read('src/skip.ts'), ugly);
  assert.equal(p.read('dist/a.ts'), ugly);
  assert.deepEqual(p.run(0, 'format', '--write').changedFiles, []);
  p.put('src/main.ts', ugly);
  linkSync(join(p.root, 'src/skip.ts'), join(p.root, 'src/z.ts'));
  const partial = p.run(2, 'format', '--write');
  assert.deepEqual(partial.changedFiles, ['src/main.ts']);
  assert.equal(p.read('src/skip.ts'), ugly);
});

test('project failures take precedence over findings and do not stop other checks', (t) => {
  const p = fixture(t);
  p.put('src/index.ts', 'export const x=1;');
  p.config({ ...off, format: {}, typecheck: {} });
  const r = p.run(2, 'check');
  assert.equal(r.summary.errors, 1);
  assert.equal(r.summary.toolErrors, 1);
  assert.equal(r.failures[0].check, 'typecheck');
  const text = p.call('check', '--root', '.', '--config', 'quality.config.json');
  assert.match(text.stdout, /quality-kit format --root \. --config quality.config.json/);
  assert.match(text.stderr, /NO_INPUT/);
});
