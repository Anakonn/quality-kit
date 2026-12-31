import { point } from '../core.js';
import type { Project } from '../project.js';
import type { Emit } from './check.js';
import { artifacts, history, type Step } from './history.js';
import { protect, type Baseline } from './release.js';

function description(sql: string) {
  const header = sql.match(/^(?:\s+|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*/)?.[0] ?? '';
  const fields = { purpose: '', order: '' };
  let section: keyof typeof fields | undefined;
  for (const raw of header.split(/\r?\n/)) {
    const text = raw
      .replace(/^\s*(?:--|\/\*+|\*)\s*/, '')
      .replace(/\*\/\s*$/, '')
      .trim();
    const label =
      /^(목적|purpose|실행\s*순서|(?:execution\s+)?order|선행\s*조건|prerequisites?)(?:\s*[:：-]\s*|\s+|$)/i.exec(
        text
      );
    if (label) {
      section = /목적|purpose/i.test(label[1])
        ? 'purpose'
        : /순서|order/i.test(label[1])
          ? 'order'
          : undefined;
    }
    if (section) fields[section] += text.slice(label?.[0].length ?? 0).trim();
  }
  return {
    header,
    complete: Object.values(fields).every(
      (s) => /[\p{L}\d]/u.test(s) && !/^(?:TODO|TBD|FIXME)$/i.test(s)
    )
  };
}

function inspectSQL(project: Project, step: Step & { custom: boolean }, emit: Emit) {
  const sql = project.text(step.sql);
  const name = step.tag.replace(/^\d+_/, '');
  const { header, complete } = description(sql);
  const at = point(step.sql);
  if (!sql.slice(header.length).trim()) emit('MIG001', at, 'Migration contains no SQL.');
  const custom =
    step.custom || /^custom(?:_|$)/.test(name) || /custom sql migration file/i.test(header);
  if (custom && (!/^custom_.+/.test(name) || !complete))
    emit(
      'MIG002',
      at,
      'Use custom_<name> and document both purpose and execution order in the SQL header.'
    );
}

export function migrations(
  project: Project,
  dirs: string[],
  base: Baseline | undefined,
  emit: Emit
) {
  for (const dir of dirs) {
    const files = artifacts(dir, project.metadata);
    if (base) protect(project, dir, files, base, emit);
    for (const step of history(project, dir, files, emit)) inspectSQL(project, step, emit);
  }
}
