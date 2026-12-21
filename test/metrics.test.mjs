import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { fixture } from './helpers.mjs';

// Ten tokens per statement in Fallow's pinned mild mode.
function block(name = 'a') {
  return Array.from(
    { length: 8 },
    (_, i) => name + i + ' += b' + i + ' + c' + i + ' + d' + i + ' + ' + i + ';'
  ).join('\n');
}

test('both duplication limits are inclusive and zero gates on one group', (t) => {
  const p = fixture(t);
  const pair = (text) => {
    p.put('src/index.ts', text);
    p.put('src/b.ts', text);
  };
  pair(block().replace('\n', ' '));
  p.run(0, 'dupes');
  pair(block().replace('a0 += b0', '++b0'));
  p.run(0, 'dupes');
  pair(block());
  const report = p.run(1, 'dupes');
  assert.equal(report.summary.errors, 1);
  const [item] = report.diagnostics;
  assert.equal(item.ruleId, 'duplication/clone');
  assert.equal(item.location.path, 'src/b.ts');
  assert.equal(item.related[0].path, 'src/index.ts');
  assert.match(item.message, /8 lines \(80 tokens\)/);
  p.config({ duplication: { threshold: 100 } });
  p.run(0, 'dupes');
  p.config({ duplication: { threshold: 99.999, severity: 'warn' } });
  assert.equal(p.run(0, 'dupes').summary.warnings, 1);
  assert.equal(p.run(1, 'dupes', '--max-warnings', '0').checks[0].status, 'passed');
});

test('filter the corpus before comparing and include repeats within one file', (t) => {
  const p = fixture(t);
  p.put('src/index.ts', block());
  p.put('test/example.ts', block());
  p.config({ duplication: { include: ['src/**/*.ts'] } });
  assert.equal(p.run(0, 'dupes').checks[0].files, 1);
  p.put('src/index.ts', block() + '\nconsole.log(0);\n' + block());
  const same = p.run(1, 'dupes');
  assert.equal(same.diagnostics[0].related[0].path, 'src/index.ts');
  p.config({ duplication: { include: ['missing/*'] } });
  p.run(2, 'dupes');
});

test('equality passes and a function exceeding both limits creates two separate warnings', (t) => {
  const p = fixture(t);
  p.put(
    'src/index.ts',
    'export function branch(n:number){ if(n>0){ if(n>2) return 2; } return 0; }\n'
  );
  p.config({ complexity: { cognitive: 3, cyclomatic: 3 } });
  assert.equal(p.run(0, 'complexity').summary.warnings, 0);
  p.config({ complexity: { cognitive: 2, cyclomatic: 2 } });
  const report = p.run(0, 'complexity', '--max-warnings', '2');
  assert.deepEqual(
    report.diagnostics.map((d) => d.ruleId),
    ['complexity/cognitive', 'complexity/cyclomatic']
  );
  assert.equal(p.run(1, 'complexity', '--max-warnings', '1').summary.warnings, 2);
});

test('a rotated import cycle is counted once and does not leak into dead-code', (t) => {
  const p = fixture(t);
  p.put('src/index.ts', "import { b } from './b';\nexport function a(){return b();}\n");
  p.put('src/b.ts', "import { a } from './index';\nexport function b(){return a();}\n");
  const r = p.run(0, 'architecture');
  assert.equal(r.summary.warnings, 1);
  assert.equal(r.diagnostics[0].related.length, 1);
  assert.equal(r.diagnostics[0].ruleId, 'architecture/cycle');
  assert.ok(!p.run(0, 'dead-code').diagnostics.length);
  p.config({ architecture: { cycles: 'error' } });
  p.run(1, 'architecture');
});
