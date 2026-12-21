import { strict as assert } from 'node:assert';
import { chmodSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fixture, off } from './helpers.mjs';

const custom =
  'id: no-debug\nlanguage: TypeScript\nseverity: error\nmessage: Use the logger.\nrule:\n  pattern: console.log($X)\n';

test('zero config is repeatable, read-only even for incremental builds, and unaffected by engine configuration', (t) => {
  const p = fixture(t, true);
  p.put('tsconfig.json', {
    compilerOptions: { incremental: true, types: [], skipLibCheck: true, strict: true },
    include: ['src']
  });
  p.put('.oxlintrc.json', 'invalid');
  p.put('sgconfig.yml', 'invalid');
  p.put('.fallowrc.json', 'invalid');
  p.put('.gitignore', 'src/index.ts\n');
  const names = readdirSync(p.root, { recursive: false }).sort();
  const first = p.run(0, 'check');
  const second = p.run(0, 'check');
  assert.deepEqual(first, second);
  assert.equal(first.checks.length, 8);
  assert.equal(first.preset, 'base');
  assert.deepEqual(names, readdirSync(p.root).sort());
  assert.equal(p.read('src/index.ts'), 'export const answer = 42;\n');
  assert.equal(first.checks.at(-1).status, 'skipped');
  assert.equal(first.checks.filter((c) => c.status === 'passed').length, 7);
});

test('type-aware linting, syntax-only targets, compiler and rule locations belong to separate checks', (t) => {
  const p = fixture(t, true);
  p.config({
    lint: { typeAware: true },
    format: { ignore: ['src/generated.ts'] },
    rules: ['checks']
  });
  p.put('checks/sub/test.yaml', custom);
  const sensitive = 'example-string-not-for-reports';
  const firstLine = "const emoji = '📚'; console.log(emoji); Promise.resolve(1);";
  p.put('src/index.ts', firstLine + "\nexport const bad: number = '" + sensitive + "';\n");
  p.put('src/generated.ts', 'export const n: number="no";');
  p.put('scripts/sample.mjs', 'const unused = 0;\n');
  const all = p.run(1, 'check');
  assert.equal(JSON.stringify(all).includes(sensitive), false);
  const find = (rule) => all.diagnostics.filter((d) => d.ruleId === rule);
  assert.equal(find('typecheck/TS2322').length, 2);
  assert.equal(find('lint/typescript/no-floating-promises').length, 1);
  assert.equal(
    find('lint/typescript/no-floating-promises')[0].location.column,
    firstLine.indexOf('Promise') + 1
  );
  assert.equal(find('lint/eslint/no-unused-vars')[0].location.path, 'scripts/sample.mjs');
  assert.equal(find('rules/no-debug')[0].location.column, firstLine.indexOf('console') + 1);
  assert.equal(all.checks[0].files, 2);
  const doctor = p.run(0, 'doctor');
  assert.match(doctor.checks[1].details.join('\n'), /Type-aware files: 2. Standard files: 1/);
  for (const check of all.checks) {
    const r = p.run(check.status === 'failed' ? 1 : 0, check.name);
    assert.deepEqual(r.checks, [check]);
    assert.deepEqual(
      r.diagnostics,
      all.diagnostics.filter((d) => d.check === check.name)
    );
  }
  p.run(0, 'format', '--write');
  assert.equal(p.read('src/generated.ts'), 'export const n: number="no";');
});

test('a config outside of root source folders and a nonstandard TypeScript project', (t) => {
  const p = fixture(t, true);
  p.put('configs/tsconfig.web.json', {
    compilerOptions: { types: [], strict: true, skipLibCheck: true },
    include: ['../src']
  });
  p.put('configs/tool.json', {
    schemaVersion: 1,
    ...off,
    typecheck: { project: 'configs/tsconfig.web.json' },
    lint: { typeAware: true }
  });
  p.put('src/index.ts', 'Promise.resolve(1);\n');
  const r = p.run(1, 'check', '--root', '.', '--config', 'configs/tool.json');
  assert.equal(r.diagnostics[0].ruleId, 'lint/typescript/no-floating-promises');
  p.config({ lint: { typeAware: true }, include: ['script.mjs'] });
  p.put('script.mjs', 'const x = 1;\n');
  p.run(2, 'lint');
});

test('rule loading rejects unsupported, broken and duplicate configs, with one warning per match', (t) => {
  const p = fixture(t);
  p.config({ ...off, rules: ['checks'] });
  p.run(2, 'check');
  mkdirSync(join(p.root, 'checks'));
  p.run(2, 'rules');
  for (const invalid of [
    custom + 'fix: rewritten\n',
    custom + '\n---\n' + custom,
    custom.replace('TypeScript', 'Python'),
    custom.replace('error', 'hint'),
    custom.replace('pattern', 'notARule'),
    '[broken',
    ''
  ]) {
    p.put('checks/config.yml', invalid);
    p.run(2, 'rules');
  }
  p.put('sgconfig.yml', 'broken: [');
  p.put('checks/config.yml', custom.replace('error', 'warning'));
  p.put('src/index.ts', 'console.log(12);\nconsole.log(23);\n');
  const r = p.run(1, 'check', '--max-warnings', '1');
  assert.equal(r.summary.warnings, 2);
  assert.ok(r.diagnostics.every((d) => d.severity === 'warn'));
  assert.ok(!existsSync(join(p.root, 'dist')));
});

test('a broken compiler result cannot be treated as a clean report', (t) => {
  const p = fixture(t);
  p.put('tsconfig.json', { include: ['src'] });
  p.put('node_modules/typescript/package.json', {
    name: 'typescript',
    version: '7.0.0',
    bin: { tsc: 'tsc' }
  });
  const tool = p.put(
    'node_modules/typescript/tsc',
    "#!/usr/bin/env node\nconsole.log(process.argv.includes('--version') ? 'Version 7.0.0' : '{');\n"
  );
  chmodSync(tool, 0o755);
  assert.equal(p.run(2, 'typecheck').failures[0].code, 'INVALID_REPORT');
});
