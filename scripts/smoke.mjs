import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { frameworks } from './consumer.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const [selection = 'npm', output] = process.argv.slice(2);
const install = {
  npm: ['install', '--ignore-scripts', '--no-audit', '--no-fund'],
  pnpm: ['install', '--ignore-scripts'],
  bun: ['install', '--ignore-scripts']
};
const managers = selection === 'all' ? Object.keys(install) : [selection];
for (const manager of managers) assert.ok(Object.hasOwn(install, manager));
const dir = mkdtempSync(join(tmpdir(), 'quality-pack-'));
const log = { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' };

function pack() {
  const [tar] = JSON.parse(
    execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', dir], log)
  );
  assert.equal(tar.name, pkg.name);
  assert.equal(tar.version, pkg.version);
  const paths = tar.files.map((f) => f.path);
  for (const path of [
    'dist/cli.js',
    'dist/standards/index.js',
    'dist/standards/guide.js',
    'guides/elysia.md',
    'guides/api.md',
    'guides/drizzle.md',
    'guides/migration.md',
    'dist/index.js',
    'dist/index.d.ts',
    'schemas/config-v1.schema.json',
    'schemas/report-v1.schema.json',
    'LICENSE',
    'README.md',
    'NOTICE.md'
  ]) {
    assert.ok(paths.includes(path), 'Missing ' + path);
  }
  for (const name of paths)
    assert.match(
      name,
      /^(?:dist\/(?:standards\/)?[\w-]+(?:\.d\.ts|\.js)|guides\/(?:api|drizzle|elysia|migration)\.md|schemas\/(?:config|report)-v1\.schema\.json|LICENSE|README\.md|NOTICE\.md|package\.json)$/
    );
  console.log(
    tar.entryCount,
    'files',
    tar.size,
    'packed',
    tar.unpackedSize,
    'unpacked',
    tar.integrity
  );
  return tar.filename;
}

function smoke(manager, file) {
  const target = join(dir, 'consumer-' + manager);
  const run = (exe, args) => execFileSync(exe, args, { ...log, cwd: target });
  const put = (path, data) =>
    writeFileSync(join(target, path), typeof data === 'string' ? data : JSON.stringify(data));
  mkdirSync(join(target, 'src'), { recursive: true });
  put('package.json', {
    name: 'sample-library',
    private: true,
    type: 'module',
    exports: './src/index.ts',
    scripts: { quality: 'quality-kit check' },
    devDependencies: {
      'quality-kit': file ? 'file:../' + file : pkg.version,
      typescript: pkg.devDependencies.typescript
    }
  });
  put('tsconfig.json', {
    compilerOptions: { strict: true, skipLibCheck: true, types: [], module: 'nodenext' },
    include: ['src', 'quality.config.ts']
  });
  put('src/index.ts', "export { half } from './math.js';\n");
  put('src/math.ts', 'export function half(x: number) {\n  return x / 2;\n}\n');
  put(
    'quality.config.ts',
    "import { defineConfig } from 'quality-kit';\n\nexport default defineConfig({\n  schemaVersion: 1,\n  preset: 'library',\n  lint: { typeAware: true },\n  rules: ['rule.yml']\n});\n"
  );
  put(
    'rule.yml',
    'id: no-debug\nlanguage: TypeScript\nseverity: error\nmessage: Remove the debug call.\nrule:\n  pattern: console.debug($X)\n'
  );
  for (const folder of ['.wtmp', '.generated', '.runtime', 'artifacts/packages']) {
    mkdirSync(join(target, folder), { recursive: true });
    put(folder + '/scratch.ts', 'console.debug(42)');
  }
  run(manager, install[manager]);
  const bin = join(target, 'node_modules/.bin/quality-kit');
  assert.match(run(bin, ['--help']), /Usage/);
  assert.equal(run(bin, ['--version']).trim(), pkg.version);
  for (const command of ['doctor', 'check']) {
    let report;
    try {
      report = JSON.parse(run(bin, [command, '--json']));
    } catch (error) {
      console.error(error.stdout);
      throw error;
    }
    if (command === 'doctor') rmSync(join(target, '.wtmp'), { recursive: true });
    assert.equal(report.exitCode, 0);
    assert.equal(report.checks.length, 8);
    assert.ok(report.checks.every((c) => c.status === 'passed'));
    assert.deepEqual(report.summary, { errors: 0, warnings: 0, toolErrors: 0 });
  }
  frameworks(target, bin, pkg.version);
  assert.equal(existsSync(join(target, 'tmp')), false);
  assert.equal(existsSync(join(target, '.wtmp')), false);
  console.log(
    manager,
    run(manager, ['--version']).trim(),
    file || 'registry@' + pkg.version,
    process.platform,
    process.arch,
    process.version,
    '8 core checks, 3 standards modules, guides and release fixtures passed'
  );
}

try {
  const file = output === '--registry' ? undefined : pack();
  for (const manager of managers) smoke(manager, file);
  if (output && file) copyFileSync(join(dir, file), output);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
