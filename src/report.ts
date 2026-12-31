import type { Check, Command, Report } from './index.js';
import { byPosition, compare, manifest, order } from './core.js';
import type { Options } from './args.js';

export function empty(command: Command | null): Report {
  return {
    schemaVersion: 1,
    version: manifest.version,
    command,
    preset: null,
    maxWarnings: null,
    checks: [],
    diagnostics: [],
    failures: [],
    changedFiles: [],
    summary: { errors: 0, warnings: 0, toolErrors: 0 },
    exitCode: 0
  };
}

const sequence: Check[] = [...order, 'elysia', 'drizzle', 'migration'];

function finish(report: Report) {
  const { diagnostics, failures, maxWarnings } = report;
  diagnostics.sort(
    (a, b) =>
      sequence.indexOf(a.check) - sequence.indexOf(b.check) ||
      (a.location && b.location
        ? byPosition(a.location, b.location)
        : Number(!!a.location) - Number(!!b.location)) ||
      compare(a.ruleId, b.ruleId) ||
      compare(a.message, b.message)
  );
  report.changedFiles.sort();
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = diagnostics.length - errors;
  report.summary = { errors, warnings, toolErrors: failures.length };
  report.exitCode = failures.length
    ? 2
    : errors || (maxWarnings !== null && warnings > maxWarnings)
      ? 1
      : 0;
}

function quote(arg: string) {
  return /^[\w./-]+$/.test(arg) ? arg : "'" + arg.replaceAll("'", "'\\''") + "'";
}
function retryOptions(report: Report, options?: Options) {
  return [
    options?.root ? ' --root ' + quote(options.root) : '',
    options?.config ? ' --config ' + quote(options.config) : '',
    report.maxWarnings !== null ? ' --max-warnings ' + report.maxWarnings : ''
  ].join('');
}

function rerun(name: Check, options?: Options) {
  if (name !== 'elysia' && name !== 'drizzle' && name !== 'migration') return name;
  return (
    'check' +
    (options?.release ? ' --release' : '') +
    (options?.base ? ' --base ' + quote(options.base) : '')
  );
}

function showDiagnostic(item: Report['diagnostics'][number]) {
  const loc = item.location;
  console.log(
    '  ' + (loc ? loc.path + ':' + loc.line + ':' + loc.column : 'project'),
    item.severity,
    item.ruleId,
    item.message
  );
  if (item.suggestion) console.log('    ' + item.suggestion);
  if (item.guide) console.log('    ' + item.guide);
  for (const rel of item.related)
    console.log('    also at ' + rel.path + ':' + rel.line + ':' + rel.column);
}

export function print(report: Report, json: boolean, options?: Options) {
  finish(report);
  if (json) {
    process.stdout.write(JSON.stringify(report) + '\n');
    return;
  }
  const retry = retryOptions(report, options);
  for (const check of report.checks) {
    const items = report.diagnostics.filter((d) => d.check === check.name);
    const engine = [check.engine, check.engineVersion].filter(Boolean).join(' ');
    console.log(
      check.status.toUpperCase().padEnd(8),
      check.name,
      engine,
      '(' + check.files + ' files)'
    );
    for (const detail of check.details) console.log('  ' + detail);
    for (const item of items) showDiagnostic(item);
    if (items.length || check.status === 'error')
      console.log('  Run again with quality-kit ' + rerun(check.name, options) + retry);
  }
  for (const path of report.changedFiles) console.log('Wrote ' + path);
  for (const f of report.failures)
    console.error([f.code, f.check, f.message].filter(Boolean).join('  '));
  const s = report.summary;
  console.log(
    s.errors + ' error(s), ' + s.warnings + ' warning(s), ' + s.toolErrors + ' tool error(s).'
  );
}
