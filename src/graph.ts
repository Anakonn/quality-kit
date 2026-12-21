import { existsSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import type { Location } from './index.js';
import {
  array,
  byPosition,
  compare,
  locationAt,
  point,
  record,
  requireConfig,
  string,
  valid
} from './core.js';
import { graph, position } from './fallow.js';
import { local, safeRelative, reportPath } from './paths.js';
import { add, type Task } from './project.js';

const kinds = {
  unused_files: 'Unreferenced file',
  unused_exports: 'Unused export',
  unused_types: 'Unused type',
  unused_dependencies: 'Unused dependency',
  unused_dev_dependencies: 'Unused development dependency',
  unused_optional_dependencies: 'Unused optional dependency',
  unlisted_dependencies: 'Undeclared dependency',
  unresolved_imports: 'Unresolved import',
  dev_dependencies_in_production: 'Runtime import declared in devDependencies'
};

function locations(task: Task, root: string, issue: Record<string, unknown>, targets: Set<string>) {
  const sources =
    issue.imported_from === undefined ? [issue] : array(issue.imported_from).map(record);
  valid(sources.length);
  const locations: Location[] = [];
  for (const row of sources) {
    const file = reportPath(root, row.path);
    if (file !== 'package.json' && !targets.has(file)) continue;
    locations.push(
      row.span_start !== undefined
        ? locationAt(file, task.project.text(file), row.span_start)
        : position(task, file, row.line, row.col)
    );
  }
  return locations.sort(byPosition);
}

// The graph root contains code, not generated JSON or other private assets.
// Probe file metadata only, and never allow an ignored path to escape the project.
function existingJson(root: string, importer: string, request: unknown): boolean {
  if (typeof request !== 'string' || !request.startsWith('.') || !request.endsWith('.json'))
    return false;
  const absolute = resolve(root, dirname(importer), request);
  const path = relative(root, absolute);
  if (!safeRelative(path) || !existsSync(absolute)) return false;
  local(root, path);
  return true;
}

function label(issue: Record<string, unknown>) {
  const name = issue.export_name ?? issue.package_name ?? issue.specifier;
  return typeof name === 'string' && safeRelative(name) && /^[@\w$./-]{1,120}$/u.test(name)
    ? ' ' + name
    : '';
}

function excepted(
  kind: string,
  issue: Record<string, unknown>,
  allowed: Set<string>,
  seen: Set<string>
) {
  if (kind !== 'dev_dependencies_in_production') return false;
  const name = string(issue.package_name);
  if (!allowed.has(name)) return false;
  seen.add(name);
  return true;
}

export async function deadCode(task: Task) {
  const settings = task.project.config.deadCode;
  requireConfig(settings, 'Enable deadCode first.');
  const report = await graph(task);
  if (!report) return;
  const targets = new Set(task.files);
  const allowed = new Set(settings.devDependencyAllowlist.map((e) => e.package));
  const seen = new Set<string>();
  for (const [kind, title] of Object.entries(kinds)) {
    for (const raw of array(report.data[kind])) {
      const issue = record(raw);
      if (excepted(kind, issue, allowed, seen)) continue;
      const [primary, ...related] = locations(task, report.root, issue, targets);
      if (!primary) continue;
      if (
        kind === 'unresolved_imports' &&
        existingJson(task.project.root, primary.path, issue.specifier)
      )
        continue;
      add(
        task,
        'dead-code/' + kind.replaceAll('_', '-'),
        title + label(issue) + '.',
        primary,
        'error',
        related
      );
    }
  }
  for (const name of allowed)
    if (!seen.has(name)) {
      add(
        task,
        'dead-code/stale-exception',
        'Remove the unused exception for ' + name + '.',
        task.project.file ? point(task.project.file) : null
      );
    }
}

function rotate(edges: Location[]) {
  let start = 0;
  for (let i = 1; i < edges.length; i++)
    if (compare(edges[i].path, edges[start].path) < 0) start = i;
  return edges.slice(start).concat(edges.slice(0, start));
}

export async function architecture(task: Task) {
  const settings = task.project.config.architecture;
  requireConfig(settings, 'Enable architecture first.');
  const report = await graph(task);
  if (!report) return;
  const targets = new Set(task.files);
  const seen = new Set<string>();
  for (const raw of array(report.data.circular_dependencies)) {
    const row = record(raw);
    const edges = array(row.edges).map((raw) => {
      const edge = record(raw);
      return position(task, reportPath(report.root, edge.path), edge.line, edge.col);
    });
    valid(edges.length > 0 && edges.length === array(row.files).length);
    const cycle = rotate(edges);
    const key = JSON.stringify(cycle.map((e) => e.path));
    if (seen.has(key)) continue;
    seen.add(key);
    const [primary, ...related] = cycle.filter((e) => targets.has(e.path));
    if (primary)
      add(
        task,
        'architecture/cycle',
        'Circular import across ' + cycle.length + ' module(s).',
        primary,
        settings.cycles,
        related
      );
  }
}
