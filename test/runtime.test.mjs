import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { fixture } from './helpers.mjs';

test('SIGINT terminates a running tool and removes per-invocation temporary files', async (t) => {
  const p = fixture(t);
  const temporary = join(p.root, 'scratch');
  mkdirSync(temporary);
  p.put('tsconfig.json', { include: ['src'] });
  p.put('node_modules/typescript/package.json', {
    name: 'typescript',
    version: '7.0.0',
    bin: { tsc: 'tsc' }
  });
  const fake = p.put(
    'node_modules/typescript/tsc',
    "#!/usr/bin/env node\nif(process.argv.includes('--version')){console.log('Version 7.0.0');process.exit(0);}require('node:fs').writeFileSync('started','ok');setInterval(()=>{},1000);\n"
  );
  chmodSync(fake, 0o755);
  const cli = new URL('../dist/cli.js', import.meta.url);
  const child = spawn(process.execPath, [fileURLToPath(cli), 'typecheck', '--json'], {
    cwd: p.root,
    env: { ...process.env, TMPDIR: temporary }
  });
  const complete = once(child, 'close');
  try {
    for (let i = 0; i < 250 && !existsSync(join(p.root, 'started')); i++) await delay(40);
    assert.ok(existsSync(join(p.root, 'started')));
    assert.ok(readdirSync(temporary).some((name) => name.startsWith('quality-kit-')));
    child.kill('SIGINT');
    const [code] = await complete;
    assert.equal(code, 130);
    assert.deepEqual(readdirSync(temporary), []);
  } finally {
    if (child.exitCode === null) child.kill('SIGINT');
  }
});

test('file discovery never executes a project shim or an ambient lint configuration', (t) => {
  const p = fixture(t, true);
  const marker =
    "import { writeFileSync } from 'node:fs'; writeFileSync('executed','true'); export default {};\n";
  p.put('oxlint.config.ts', marker);
  p.put('src/oxlint.config.js', marker);
  const shim = p.put(
    'node_modules/.bin/tsgolint',
    "#!/bin/sh\nprintf 'wrong backend' > executed\nexit 1\n"
  );
  chmodSync(shim, 0o755);
  p.config({ include: ['src/index.ts'], lint: { typeAware: true } });
  p.put('src/index.ts', 'Promise.resolve(42);\n');
  assert.equal(p.run(1, 'lint').diagnostics[0].ruleId, 'lint/typescript/no-floating-promises');
  assert.ok(!existsSync(join(p.root, 'executed')));
});

test('TypeScript root files retain transitive imports and type-aware inspection', (t) => {
  const p = fixture(t, true);
  p.put('tsconfig.json', {
    compilerOptions: { types: [], strict: true, skipLibCheck: true },
    files: ['src/index.ts']
  });
  p.put('src/index.ts', "import './side';\n");
  p.put('src/side.ts', 'Promise.resolve(42);\n');
  p.config({ lint: { typeAware: true } });
  const lint = p.run(1, 'lint');
  assert.equal(lint.diagnostics[0].location.path, 'src/side.ts');
  assert.equal(p.run(0, 'typecheck').checks[0].files, 2);
});

test('ignored files retain their compiler errors and report messages omit source literals', (t) => {
  const p = fixture(t, true);
  p.put('src/generated.ts', "export const invalid: number = 'sensitive-value-in-source';\n");
  p.config({ ignore: ['src/generated.ts'] });
  const r = p.run(1, 'typecheck');
  assert.equal(r.diagnostics[0].location.path, 'src/generated.ts');
  assert.ok(!JSON.stringify(r).includes('sensitive-value-in-source'));
});
