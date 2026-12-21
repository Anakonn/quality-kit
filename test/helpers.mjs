import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';

const repo = fileURLToPath(new URL('..', import.meta.url));
const cli = join(repo, 'dist/cli.js');
const schema = JSON.parse(readFileSync(join(repo, 'schemas/report-v1.schema.json'), 'utf8'));
const checkSchema = new Ajv2020().compile(schema);
export const off = {
  format: false,
  lint: false,
  typecheck: false,
  deadCode: false,
  duplication: false,
  complexity: false,
  architecture: false
};

export function fixture(t, compiler = false) {
  const root = mkdtempSync(join(tmpdir(), 'quality kit '));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  function put(file, data) {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n');
    return path;
  }
  put('package.json', { name: 'sample', private: true, type: 'module' });
  put('src/index.ts', 'export const answer = 42;\n');
  if (compiler) {
    put('tsconfig.json', {
      compilerOptions: { target: 'ES2023', strict: true, skipLibCheck: true, types: [] },
      include: ['src']
    });
    mkdirSync(join(root, 'node_modules'));
    symlinkSync(
      join(repo, 'node_modules/typescript'),
      join(root, 'node_modules/typescript'),
      'dir'
    );
  }
  function config(options) {
    return put('quality.config.json', { schemaVersion: 1, ...options });
  }
  function read(file) {
    return readFileSync(join(root, file), 'utf8');
  }
  function call(...args) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: root,
      encoding: 'utf8',
      timeout: 90000,
      maxBuffer: 8 * 1024 * 1024
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    return result;
  }
  function run(status, ...args) {
    const { stdout, stderr, status: actual } = call(...args, '--json');
    assert.equal(stderr, '');
    assert.equal(stdout.trim().split('\n').length, 1);
    const report = JSON.parse(stdout);
    assert.ok(checkSchema(report), JSON.stringify(checkSchema.errors));
    assert.equal(stdout.includes(root), false);
    assert.equal(actual, status, JSON.stringify(report).slice(-1400));
    assert.equal(report.exitCode, status);
    assert.equal(report.summary.toolErrors, report.failures.length);
    assert.equal(
      report.summary.errors,
      report.diagnostics.filter((d) => d.severity === 'error').length
    );
    assert.equal(
      report.summary.warnings,
      report.diagnostics.filter((d) => d.severity === 'warn').length
    );
    return report;
  }
  return { root, put, config, call, read, run };
}
