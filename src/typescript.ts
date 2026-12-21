import { writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import {
  Problem,
  array,
  integer,
  locationAt,
  parseOutput,
  point,
  record,
  requireConfig,
  string,
  valid
} from './core.js';
import { clean, local, reportPath, safeRelative } from './paths.js';
import { add, ensureInput, type Task } from './project.js';
import type { Engine, Output, Runtime } from './engine.js';

type CompilerProject = { project: string; engine: Engine; files: Set<string> };
const cache = new WeakMap<Runtime, Promise<CompilerProject>>();

async function inspect(runtime: Runtime, project: string): Promise<CompilerProject> {
  const root = runtime.root;
  local(root, project);
  const engine = await runtime.engine('typescript');
  const result = await runtime.run(engine, [
    '--showConfig',
    '--project',
    project,
    '--pretty',
    'false'
  ]);
  if (result.code !== 0)
    throw new Problem(
      'CONFIG',
      'TypeScript could not read ' + project + '. Check files, extends and compiler options.'
    );
  const options = record(parseOutput(result.stdout));
  requireConfig(
    !options.references,
    'Project references require multiple tsconfig files and are not supported.'
  );
  const files = new Set<string>();
  for (const raw of array(options.files ?? [])) {
    const file = relative(root, resolve(root, dirname(project), string(raw)));
    requireConfig(safeRelative(file), 'TypeScript sources must be under the project root.');
    local(root, file);
    files.add(file);
  }
  ensureInput(files.size, 'No source files in ' + project + '.');
  await includeImports(runtime, engine, project, files);
  return { project, files, engine };
}

// --showConfig lists the root files only. Imported modules belong to the same program.
async function includeImports(
  runtime: Runtime,
  engine: Engine,
  project: string,
  files: Set<string>
) {
  const output = await runtime.run(engine, [
    '--project',
    project,
    '--pretty',
    'false',
    '--listFilesOnly',
    '--noEmit',
    '--tsBuildInfoFile',
    join(runtime.temp, 'inspect.tsbuildinfo'),
    '--traceResolution',
    'false'
  ]);
  if (output.code !== 0) throw new Problem('CONFIG', 'Cannot enumerate the TypeScript project.');
  for (const item of output.stdout.split(/\r?\n/)) {
    if (!item || item.split('/').includes('node_modules') || !/\.[cm]?[tj]sx?$/.test(item))
      continue;
    const file = relative(runtime.root, resolve(runtime.root, item));
    requireConfig(safeRelative(file), 'Imported TypeScript files must stay inside the project.');
    local(runtime.root, file);
    files.add(file);
  }
}

function compiler(task: Task) {
  const settings = task.project.config.typecheck;
  requireConfig(settings, 'Type-aware linting requires typecheck.');
  let value = cache.get(task.runtime);
  if (!value) {
    value = inspect(task.runtime, clean(settings.project));
    cache.set(task.runtime, value);
  }
  return value;
}

// Strip values quoted by engines (including source string literal types) and paths.
function safeMessage(raw: string) {
  return raw
    .replace(/(['"\x60]).*?\1/g, '<value>')
    .replace(/(?:[A-Za-z]:)?[/\\][^ ]+/g, '<path>')
    .replace(/\S{32,}/g, '<value>')
    .replace(/\p{Cc}/gu, ' ')
    .trim()
    .slice(0, 320);
}

function validateExit(result: Output, errors: number) {
  valid(result.code === (errors > 0 ? 1 : 0), 'Engine exit code disagrees with its diagnostics.');
}
export async function typecheck(task: Task) {
  const { project, engine, files } = await compiler(task);
  task.result.files = files.size;
  task.result.details.push('TypeScript project: ' + project + '.');
  if (task.doctor) return;
  const result = await task.runtime.run(engine, [
    '--project',
    project,
    '--pretty',
    'false',
    '--noEmit',
    '--tsBuildInfoFile',
    join(task.runtime.temp, 'tsc.tsbuildinfo'),
    '--listFiles',
    'false',
    '--explainFiles',
    'false',
    '--traceResolution',
    'false',
    '--diagnostics',
    'false',
    '--extendedDiagnostics',
    'false'
  ]);
  if (result.code > 2 || result.stderr.trim())
    throw new Problem('ENGINE_FAILED', 'TypeScript stopped unexpectedly.');
  let count = 0;
  for (const line of result.stdout.split(/\r?\n/)) {
    if (!line.trim() || (count && /^\s+/.test(line))) continue;
    const match = /^(?:(.+)\((\d+),(\d+)\): )?error TS(\d+): (.+)$/.exec(line);
    valid(match, 'Unexpected TypeScript output. Check the project with tsc --noEmit.');
    const [, path, row, column, id, message] = match;
    if (!path && /^(?:5|6|1[78])\d{3}$/.test(id))
      throw new Problem('CONFIG', 'TypeScript configuration error TS' + id + '.');
    const where = path
      ? point(reportPath(task.project.root, path), Number(row), Number(column))
      : null;
    add(task, 'typecheck/TS' + id, safeMessage(message) || 'TypeScript error TS' + id + '.', where);
    count++;
  }
  valid(count > 0 === (result.code !== 0), 'Unexpected TypeScript exit status.');
}

function collectLint(task: Task, output: Output, files: string[]) {
  if (output.code > 1 || output.stderr.trim())
    throw new Problem(
      'ENGINE_FAILED',
      'Oxlint failed. Check the compiler project and platform dependencies.'
    );
  const result = record(parseOutput(output.stdout));
  valid(
    integer(result.number_of_files) === files.length,
    'Oxlint did not check the requested files.'
  );
  let errors = 0;
  const selected = new Set(files);
  for (const raw of array(result.diagnostics)) {
    const d = record(raw);
    const file = reportPath(task.project.root, d.filename);
    valid(selected.has(file));
    const labels = array(d.labels);
    const where = labels.map((label) =>
      locationAt(file, task.project.text(file), record(record(label).span).offset)
    );
    valid(d.severity === 'error' || d.severity === 'warning');
    if (d.severity === 'error') errors++;
    const rule =
      typeof d.code === 'string' ? d.code.replace(/^([^()]+)\(([^()]+)\)$/, '$1/$2') : 'syntax';
    valid(/^[\w./-]+$/.test(rule));
    add(
      task,
      'lint/' + rule,
      safeMessage(string(d.message)) || 'Lint rule violated.',
      where[0] ?? point(file),
      d.severity === 'error' ? 'error' : 'warn',
      where.slice(1).filter((p) => p.line !== where[0].line || p.column !== where[0].column)
    );
  }
  validateExit(output, errors);
}

async function runLint(task: Task, files: string[], typed?: CompilerProject) {
  if (!files.length) return;
  const path = join(task.runtime.temp, typed ? 'typed.json' : 'plain.json');
  const config = {
    categories: { correctness: 'error' },
    rules: {
      'no-unused-vars': 'error',
      ...(typed ? { 'typescript/no-floating-promises': 'error' } : {})
    }
  };
  writeFileSync(path, JSON.stringify(config));
  const backend = typed ? await task.runtime.engine('oxlint-tsgolint') : undefined;
  const flags = typed ? ['--type-aware', '--tsconfig', typed.project] : [];
  // Keep individual argument vectors well below the Unix process limit.
  for (let offset = 0; offset < files.length; offset += 128) {
    const group = files.slice(offset, offset + 128);
    const result = await task.runtime.run(
      task.engine,
      [
        '--no-ignore',
        '--threads=4',
        '-c',
        path,
        '-f',
        'json',
        ...flags,
        '--',
        ...group.map((f) => './' + f)
      ],
      task.project.root,
      backend
    );
    collectLint(task, result, group);
  }
}

export async function lint(task: Task) {
  const opt = task.project.config.lint;
  requireConfig(opt, 'Enable lint first.');
  const typed = opt.typeAware ? await compiler(task) : undefined;
  const usingTypes = task.files.filter((f) => typed?.files.has(f));
  const rest = task.files.filter((f) => !typed?.files.has(f));
  if (typed) {
    ensureInput(usingTypes.length, 'No lint targets in the TypeScript project.');
    const backend = await task.runtime.engine('oxlint-tsgolint');
    task.result.details.push(
      'oxlint-tsgolint ' +
        backend.version +
        ', ' +
        typed.project +
        ' (TypeScript ' +
        typed.engine.version +
        ').'
    );
  }
  task.result.details.push(
    'Type-aware files: ' + usingTypes.length + '. Standard files: ' + rest.length + '.'
  );
  if (task.doctor) return;
  await runLint(task, usingTypes, typed);
  await runLint(task, rest);
}
