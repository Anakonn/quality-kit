import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Problem, array, integer, parseOutput, record, valid, point } from './core.js';
import { read, reportPath } from './paths.js';
import type { Task } from './project.js';
import type { Runtime } from './engine.js';

const versions = { 'dead-code': 13, dupes: 10, health: 14 };

export async function analyze(
  task: Task,
  root: string,
  kind: keyof typeof versions,
  flags: string[]
) {
  const result = await task.runtime.run(
    task.engine,
    [kind, '--format', 'json', '--no-cache', '--max-file-size', '0', ...flags],
    root
  );
  if (result.code > 1)
    throw new Problem(
      'ENGINE_FAILED',
      'Fallow ' + kind + ' failed. Check source syntax and entries.'
    );
  const data = record(parseOutput(result.stdout));
  valid(
    data.kind === kind &&
      data.schema_version === versions[kind] &&
      data.version === task.engine.version
  );
  return { data, code: result.code };
}

/** Isolated roots avoid inherited configuration, VCS ignores, caches, and out-of-scope clones. */
export function isolated(
  task: Task,
  label: string,
  files: string[],
  settings: Record<string, unknown>,
  graph = false
) {
  const { project, runtime } = task;
  const root = project.snapshot(runtime, label, files);
  const manifest =
    graph && existsSync(join(project.root, 'package.json'))
      ? read(project.root, 'package.json')
      : '{"private":true}';
  writeFileSync(join(root, 'package.json'), manifest);
  writeFileSync(
    join(root, '.fallowrc.json'),
    JSON.stringify({ sealed: true, failOnParseError: true, ...settings })
  );
  const modules = join(project.root, 'node_modules');
  if (graph && existsSync(modules)) symlinkSync(modules, join(root, 'node_modules'), 'dir');
  else mkdirSync(join(root, 'node_modules'));
  if (graph && existsSync(join(project.root, 'tsconfig.json'))) {
    writeFileSync(join(root, 'tsconfig.json'), read(project.root, 'tsconfig.json'));
  }
  return root;
}

const graphRules = [
  'unused-files',
  'unused-exports',
  'unused-types',
  'unused-dependencies',
  'unused-dev-dependencies',
  'unused-optional-dependencies',
  'unlisted-dependencies',
  'unresolved-imports',
  'dev-dependencies-in-production',
  'circular-dependencies'
];

async function inspectGraph(task: Task) {
  const { project } = task;
  const { runtime, support, notes } = project.entries();
  const extra =
    project.file && project.sources.includes(project.file) && !runtime.includes(project.file)
      ? [project.file]
      : [];
  const root = isolated(
    task,
    'graph',
    project.sources,
    {
      entry: runtime,
      supportEntry: [...new Set([...support, ...extra])],
      rules: Object.fromEntries(graphRules.map((key) => [key, 'error']))
    },
    true
  );
  const listed = await task.runtime.run(
    task.engine,
    ['list', '--files', '--entry-points', '--format', 'json', '--no-cache', '--max-file-size', '0'],
    root
  );
  if (listed.code !== 0)
    throw new Problem('ENGINE_FAILED', 'Fallow could not inspect the project graph.');
  const list = record(parseOutput(listed.stdout));
  const found = new Set(array(list.files).map((raw) => reportPath(root, raw)));
  valid(found.size === integer(list.file_count));
  const missing = project.sources.find((file) => !found.has(file));
  if (missing)
    throw new Problem(
      'ENGINE_FAILED',
      'Fallow did not discover ' + missing + '. Check source and entry mappings.'
    );
  const entries = array(list.entry_points)
    .map((row) => reportPath(root, record(row).path))
    .sort();
  valid(entries.length === integer(list.entry_point_count));
  for (const requested of [...runtime, ...support]) {
    if (!entries.includes(requested))
      throw new Problem('CONFIG', 'Fallow could not map entry ' + requested + '.');
  }
  const details = [
    'Runtime entries: ' + runtime.join(', ') + '.',
    'Support entries: ' + (support.join(', ') || 'none') + '.',
    'Fallow entries: ' + [...new Set(entries)].join(', ') + '.',
    ...notes
  ];
  return { root, details };
}
const plans = new WeakMap<Runtime, ReturnType<typeof inspectGraph>>();
const reports = new WeakMap<Runtime, ReturnType<typeof analyze>>();

export async function graph(task: Task) {
  let plan = plans.get(task.runtime);
  if (!plan) {
    plan = inspectGraph(task);
    plans.set(task.runtime, plan);
  }
  const { root, details } = await plan;
  if (task.doctor) {
    task.result.details.push(...details);
    return;
  }
  let pending = reports.get(task.runtime);
  if (!pending) {
    pending = analyze(task, root, 'dead-code', ['--fail-on-issues']);
    reports.set(task.runtime, pending);
  }
  const { data, code } = await pending;
  const issues = integer(data.total_issues);
  valid(
    integer(record(data.summary).total_issues) === issues &&
      integer(record(data.entry_points).total) > 0
  );
  valid(code === 0 || issues > 0);
  verifyCounts(data);
  return { data, root };
}

function verifyCounts(data: Record<string, unknown>) {
  const summary = record(data.summary);
  const counts = new Map<string, number>();
  for (const name of graphRules) {
    const field = name.replaceAll('-', '_');
    const group = ['unused_dev_dependencies', 'unused_optional_dependencies'].includes(field)
      ? 'unused_dependencies'
      : field;
    counts.set(group, (counts.get(group) ?? 0) + array(data[field]).length);
  }
  for (const [key, n] of counts)
    valid(integer(summary[key]) === n, 'Fallow summary and detail counts disagree.');
}

export function position(task: Task, path: string, line: unknown, col: unknown) {
  const row = integer(line ?? 1, 1);
  const bytes = integer(col ?? 0);
  if (!bytes) return point(path, row);
  const text = task.project.text(path).split('\n')[row - 1];
  valid(text !== undefined && bytes <= Buffer.byteLength(text));
  return point(path, row, Buffer.from(text).toString('utf8', 0, bytes).length + 1);
}
