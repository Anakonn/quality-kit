import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { fixture } from './helpers.mjs';

test('preserve re-exports, require original paths for built libraries and honor custom source entries', (t) => {
  const p = fixture(t);
  p.put('package.json', { name: 'lib', exports: { '.': { import: './src/index.ts' } } });
  p.put('src/index.ts', "export { keep } from './feature';\n");
  p.put(
    'src/feature.ts',
    'export const keep=1;\nexport const extra=2;\nexport type Old = number;\n'
  );
  p.config({ preset: 'library' });
  const r = p.run(1, 'dead-code');
  assert.deepEqual(
    r.diagnostics.map((d) => [d.ruleId, d.location.line]),
    [
      ['dead-code/unused-exports', 2],
      ['dead-code/unused-types', 3]
    ]
  );
  assert.match(r.diagnostics[0].message, /extra/);
  assert.match(r.diagnostics[1].message, /Old/);
  p.put('package.json', { name: 'lib', main: 'dist/index.js' });
  p.run(2, 'dead-code');
  p.config({ preset: 'library', entry: ['src/index.ts'], ignore: ['src/feature.ts'] });
  p.run(0, 'dead-code');
  p.config({ entry: ['src/index.ts', 'missing/**'] });
  p.run(2, 'architecture');
  p.config({ supportEntry: ['missing.ts'] });
  p.run(2, 'dead-code');
});

test('worker defaults preserve local, build, and spec helpers, including an ignored bridge', (t) => {
  const p = fixture(t);
  p.config({ preset: 'cloudflare-worker', ignore: ['src/bridge.ts'] });
  p.put('src/index.ts', "import 'cloudflare:workers'; import './bridge';\n");
  p.put('src/bridge.ts', "import { run } from './helper'; run();\n");
  p.put('src/helper.ts', 'export function run(){}\n');
  for (const [i, path] of ['src/local.ts', 'build.ts', 'test/wrapper.test.mjs'].entries()) {
    const file = 'helper' + i;
    const prefix = i === 0 ? './' : i === 1 ? './src/' : '../src/';
    p.put(path, "import { run } from '" + prefix + file + ".ts'; run();\n");
    p.put('src/' + file + '.ts', 'export function run(){}\n');
  }
  p.run(0, 'dead-code');
  p.config({
    preset: 'cloudflare-worker',
    typecheck: false,
    supportEntry: ['build.ts', 'src/local.ts', 'src/index.ts', 'test/*.mjs', 'optional/*.ts']
  });
  const report = p.run(0, 'doctor');
  const details = report.checks.find((c) => c.name === 'dead-code').details.join('\n');
  assert.match(details, /takes precedence/);
  assert.match(details, /optional/);
  assert.match(details, /Fallow entries:/);
});

test('exceptions are narrow, need a reason, and expire as soon as runtime use disappears', (t) => {
  const p = fixture(t);
  const pkg = {
    name: 'sample',
    private: true,
    devDependencies: { runtime: '1.0.0', extra: '1.0.0' }
  };
  p.put('package.json', pkg);
  p.put('src/index.ts', "import 'runtime';\nimport 'extra';\n");
  const first = p.run(1, 'dead-code');
  assert.equal(first.diagnostics.length, 2);
  assert.ok(
    first.diagnostics.every((d) => d.ruleId === 'dead-code/dev-dependencies-in-production')
  );
  const devDependencyAllowlist = ['runtime', 'extra'].map((name) => ({
    package: name,
    reason: 'Bundled using the build tool.'
  }));
  p.config({ deadCode: { devDependencyAllowlist } });
  p.run(0, 'dead-code');
  p.put('src/index.ts', "import 'not-declared';\nimport 'extra';\n");
  const next = p.run(1, 'dead-code');
  assert.deepEqual(next.diagnostics.map((d) => d.ruleId).sort(), [
    'dead-code/stale-exception',
    'dead-code/unlisted-dependencies',
    'dead-code/unused-dev-dependencies'
  ]);
});

test('generated JSON imports resolve without including assets in the source graph', (t) => {
  const p = fixture(t);
  p.put('tsconfig.json', {
    compilerOptions: { moduleResolution: 'bundler', resolveJsonModule: true },
    include: ['src']
  });
  p.put(
    'src/index.ts',
    "import data from '../.generated/generated.json' with { type: 'json' };\nconsole.log(data);\n"
  );
  p.put('.generated/generated.json', { version: 1 });
  p.put('.generated/worker.js', 'export const generated = true;\n');
  p.run(0, 'dead-code');
});
