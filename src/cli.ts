#!/usr/bin/env node
import { initialize, loadConfig } from './config.js';
import { parse, requested, type Options } from './args.js';
import { asFailure, order, Problem } from './core.js';
import { Runtime, engineFor } from './engine.js';
import type { EngineCheck, CheckResult, Report } from './index.js';
import { rootOf, local } from './paths.js';
import { Project, field, ensureInput, type Task } from './project.js';
import { empty, print } from './report.js';
import { format } from './format.js';
import { lint, typecheck } from './typescript.js';
import { deadCode, architecture } from './graph.js';
import { dupes, complexity } from './metrics.js';
import { rules } from './rules.js';

const runners: Record<EngineCheck, (t: Task) => Promise<void>> = {
  format,
  lint,
  typecheck,
  'dead-code': deadCode,
  dupes,
  complexity,
  architecture,
  rules
};

async function run(project: Project, runtime: Runtime, options: Options, report: Report) {
  const doctor = options.command === 'doctor';
  const all = doctor || options.command === 'check';
  const selected = order.filter((n) => all || n === options.command);
  const notes = doctor ? project.describe() : [];
  for (const name of selected) {
    if (runtime.interrupted) break;
    const key = field(name);
    const enabled =
      name === 'rules' ? project.config.rules.length > 0 : project.config[key] !== false;
    const result: CheckResult = {
      name,
      status: 'passed',
      engine: engineFor(name),
      engineVersion: null,
      files: 0,
      details: []
    };
    if (!report.checks.length) result.details.push(...notes);
    report.checks.push(result);
    try {
      if (!enabled) {
        disabled(result, name, all);
        continue;
      }
      await runCheck(project, runtime, options, report, result, name);
    } catch (err) {
      result.status = 'error';
      report.failures.push(asFailure(name, err));
    }
  }
  if (all && !runtime.interrupted) {
    const { standards } = await import('./standards/index.js');
    await standards(project, options, report);
  }
  if (report.checks.every((c) => c.status === 'skipped'))
    throw new Problem('NO_INPUT', 'Enable at least one check.');
}

function disabled(result: CheckResult, name: EngineCheck, all: boolean) {
  const message =
    name === 'rules'
      ? 'Add YAML files to rules to enable this check.'
      : 'Set ' + field(name) + ' to an object to enable this check.';
  if (!all) throw new Problem('CONFIG', message);
  result.status = 'skipped';
  result.details.push(message);
}

async function runCheck(
  project: Project,
  runtime: Runtime,
  options: Options,
  report: Report,
  result: CheckResult,
  name: EngineCheck
) {
  const doctor = options.command === 'doctor';
  const files = project.files(name);
  if (name !== 'typecheck') {
    result.files = files.length;
    ensureInput(files.length);
  }
  if (name === 'typecheck' && project.config.typecheck)
    local(project.root, project.config.typecheck.project);
  const engine = await runtime.engine(engineFor(name));
  result.engineVersion = engine.version;
  await runners[name]({
    project,
    runtime,
    engine,
    result,
    report,
    files,
    doctor,
    write: options.write
  });
  if (report.diagnostics.some((d) => d.check === name && d.severity === 'error'))
    result.status = 'failed';
}

async function detected(options: Options) {
  const { discover, describe } = await import('./standards/discovery.js');
  const root = rootOf(options.root ?? '.');
  const config = await loadConfig(root, options.config);
  return describe(discover(new Project(root, config.options, config.file)));
}

async function main(args: string[]) {
  const report = empty(requested(args));
  let options: Options | undefined;
  let runtime: Runtime | undefined;
  try {
    const parsed = parse(args);
    if (typeof parsed === 'string') {
      process.stdout.write(parsed);
      return 0;
    }
    options = parsed;
    report.maxWarnings = options.maxWarnings;
    if (options.command === 'check') report.mode = options.release ? 'release' : 'default';
    if (options.command === 'guide') {
      const { guide } = await import('./standards/guide.js');
      if (options.topics.length) guide(options.topics, options.json);
      else guide([], options.json, await detected(options));
      return 0;
    }
    const root = rootOf(options.root ?? '.');
    if (options.command === 'init') {
      process.stdout.write(initialize(root, options.preset, options.write));
      return 0;
    }
    const config = await loadConfig(root, options.config);
    report.preset = config.options.preset;
    const project = new Project(root, config.options, config.file);
    runtime = new Runtime(root);
    process.on('SIGINT', runtime.stop);
    await run(project, runtime, options, report);
  } catch (err) {
    report.failures.push(asFailure(null, err));
  } finally {
    if (runtime) {
      process.off('SIGINT', runtime.stop);
      try {
        runtime.clean();
      } catch {
        report.failures.push({
          check: null,
          code: 'IO',
          message: 'Could not remove temporary files.'
        });
      }
    }
  }
  if (runtime?.interrupted) return 130;
  print(report, args.includes('--json'), options);
  return report.exitCode;
}

process.exitCode = await main(process.argv.slice(2));
