import { isDeepStrictEqual } from 'node:util';
import { isObject, point, Problem } from '../core.js';
import type { Project } from '../project.js';
import type { Emit } from './check.js';

type Data = Record<string, unknown>;
export interface Step {
  tag: string;
  sql: string;
  snapshot: string;
}
export const journalPath = '/meta/_journal.json';
const firstId = '00000000-0000-0000-0000-000000000000';

export function artifacts(dir: string, paths: Iterable<string>) {
  const result = new Set<string>();
  for (const file of paths) {
    if (!file.startsWith(dir + '/')) continue;
    const part = file.slice(dir.length + 1);
    if (
      /^(?:[^/]+\.sql|meta\/(?:_journal|[^/]+_snapshot)\.json|[^/]+\/(?:migration\.sql|snapshot\.json))$/.test(
        part
      )
    )
      result.add(file);
  }
  return result;
}

function json(project: Project, file: string, emit: Emit) {
  try {
    const data: unknown = JSON.parse(project.text(file));
    if (isObject(data)) return data;
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
  }
  emit('MIG001', point(file), 'Expected a valid JSON object.');
}

function journalEntry(value: unknown, idx: number): value is { tag: string; when: number } {
  return (
    isObject(value) &&
    value.idx === idx &&
    typeof value.tag === 'string' &&
    /^\d+_[^/\\\p{Cc}]+$/u.test(value.tag) &&
    Number.isSafeInteger(value.when)
  );
}

function legacy(project: Project, dir: string, files: Set<string>, emit: Emit) {
  const journal = dir + journalPath;
  if (!files.delete(journal)) {
    emit('MIG001', point(journal), 'Missing Drizzle migration journal.');
    return [];
  }
  const data = json(project, journal, emit);
  if (!data) return [];
  if (data.version && data.version !== '7' && data.version !== 7) unsupported(journal);
  if (!Array.isArray(data.entries) || data.dialect !== 'postgresql' || !data.version) {
    emit('MIG001', point(journal), 'Expected a PostgreSQL journal with ordered entries.');
    return [];
  }
  let last = -1;
  const steps: Step[] = [];
  for (const [idx, entry] of data.entries.entries()) {
    if (!journalEntry(entry, idx) || entry.when <= last) {
      emit('MIG001', point(journal), 'Invalid or unordered journal entry ' + idx + '.');
      continue;
    }
    last = entry.when;
    const tag = entry.tag;
    steps.push({
      tag,
      sql: dir + '/' + tag + '.sql',
      snapshot: dir + '/meta/' + tag.split('_')[0] + '_snapshot.json'
    });
  }
  return steps;
}

function modern(dir: string, files: Set<string>, emit: Emit) {
  const tags = new Set<string>();
  for (const f of files) {
    const tag = f.slice(dir.length + 1).split('/')[0];
    if (!/^\d+_.+/.test(tag)) emit('MIG001', point(f), 'Expected a numbered migration directory.');
    else tags.add(tag);
  }
  return [...tags].sort().map((tag) => ({
    tag,
    sql: dir + '/' + tag + '/migration.sql',
    snapshot: dir + '/' + tag + '/snapshot.json'
  }));
}

function unsupported(file: string): never {
  throw new Problem(
    'NO_INPUT',
    'Unsupported PostgreSQL history format in ' +
      file +
      '. Check the Drizzle Kit version and the migration guide.'
  );
}

function parents(data: Data, file: string, flat: boolean) {
  const version = typeof data.version === 'number' ? String(data.version) : data.version;
  if (!data.version) return;
  if (flat) {
    if (version !== '7') unsupported(file);
    if (data.dialect === 'postgresql' && isObject(data.tables)) return [data.prevId];
    return;
  }
  if (typeof version !== 'string' || !['8', '9', '10'].includes(version)) unsupported(file);
  if (
    (data.dialect !== 'postgres' && data.dialect !== 'postgresql') ||
    !Array.isArray(data.prevIds)
  )
    return;
  if (version === '10' && !validDelta(data)) return;
  return data.prevIds;
}

function validDelta(data: Data) {
  if (data.type === 'base') return Array.isArray(data.ddl);
  return data.type === 'diff' && Array.isArray(data.deltas);
}

function append(
  data: Data,
  file: string,
  flat: boolean,
  ids: Set<string>,
  emit: Emit,
  latest: unknown
) {
  const prev = parents(data, file, flat);
  const id = data.id;
  if (typeof id !== 'string' || !id.trim() || ids.has(id) || !prev?.length) {
    emit('MIG001', point(file), 'Invalid snapshot format or repeated snapshot identity.');
    return;
  }
  if (
    (flat && prev[0] !== latest) ||
    new Set(prev).size !== prev.length ||
    prev.some((parent) => !ids.has(parent)) ||
    (ids.size > 1 && prev.includes(firstId))
  )
    emit('MIG001', point(file), 'Snapshot parent is missing, repeated or out of order.');
  ids.add(id);
}

function sameStructure(current: Data, previous: Data | undefined) {
  if (current.type === 'diff') return Array.isArray(current.deltas) && current.deltas.length === 0;
  if (!previous || current.dialect !== 'postgresql') return false;
  const normalized = (d: Data) => ({ ...d, id: null, prevId: null });
  return isDeepStrictEqual(normalized(current), normalized(previous));
}

function consume(files: Set<string>, path: string, emit: Emit) {
  if (files.delete(path)) return true;
  emit('MIG001', point(path), 'Missing or repeated migration artifact.');
  return false;
}

export function history(project: Project, dir: string, files: Set<string>, emit: Emit) {
  const flat = [...files].some(
    (f) => f.startsWith(dir + '/meta/') || !f.slice(dir.length + 1).includes('/')
  );
  const list = flat ? legacy(project, dir, files, emit) : modern(dir, files, emit);
  const ids = new Set([firstId]);
  const steps = [];
  let previous: Data | undefined;
  let order = -1n;
  for (const entry of list) {
    const n = BigInt(entry.tag.split('_')[0]);
    if (n <= order) emit('MIG001', point(entry.sql), 'Duplicate or unordered migration prefix.');
    order = n;
    const found = consume(files, entry.sql, emit);
    const data = consume(files, entry.snapshot, emit)
      ? json(project, entry.snapshot, emit)
      : undefined;
    if (data) append(data, entry.snapshot, flat, ids, emit, previous?.id ?? firstId);
    if (found) steps.push({ ...entry, custom: !!data && sameStructure(data, previous) });
    previous = data;
  }
  for (const f of files) emit('MIG001', point(f), 'Unmatched migration artifact.');
  return steps;
}
