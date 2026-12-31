import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { isObject, point, Problem, requireConfig } from '../core.js';
import { safeRelative } from '../paths.js';
import type { Project } from '../project.js';
import type { Emit } from './check.js';
import { artifactRoot, type Discovery } from './discovery.js';
import { artifacts, journalPath } from './history.js';

export interface Baseline {
  sha: string;
  files: Map<string, string>;
}

// Restrict Git to local object reads. Never run filters, credentials or a fetch,
// even for a partial clone. The consumer does not need a writable checkout.
function git(project: Project, ...args: string[]) {
  const result = spawnSync('git', ['--no-replace-objects', ...args], {
    cwd: project.root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: 30000,
    env: {
      PATH: '/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_NO_LAZY_FETCH: '1',
      GIT_TERMINAL_PROMPT: '0',
      GIT_OPTIONAL_LOCKS: '0'
    }
  });
  if (result.status === 0) return result.stdout;
}

function readTree(project: Project, sha: string) {
  const tree = git(project, 'ls-tree', '-rz', sha, '--', '.');
  if (tree === undefined)
    throw new Problem(
      'NO_INPUT',
      'Cannot read the release tree. Provide the complete local Git history.'
    );
  const files = new Map<string, string>();
  for (const row of tree.split('\0')) {
    const m = /^100[0-7]{3} blob ([0-9a-f]+)\t(.+)$/.exec(row);
    if (m && safeRelative(m[2]) && /\.(sql|json)$/.test(m[2])) files.set(m[2], m[1]);
  }
  return files;
}

function original(project: Project, id: string) {
  const data = git(project, 'cat-file', 'blob', id);
  if (data === undefined)
    throw new Problem('NO_INPUT', 'Missing Git object. Prepare the full release baseline locally.');
  try {
    return JSON.parse(data) as unknown;
  } catch {
    throw new Problem(
      'NO_INPUT',
      'Invalid JSON in release history. Check the production baseline.'
    );
  }
}

function oldRoots(project: Project, files: Map<string, string>, d: Discovery) {
  const roots = new Set(d.migrations);
  const candidates = new Map<string, string | undefined>();
  for (const [file, id] of files) {
    const dir = artifactRoot(file);
    if (
      !dir ||
      roots.has(dir) ||
      /(^|\/)(?:__tests__|tests?|__fixtures__|node_modules|dist|build)(\/|$)/.test(dir)
    )
      continue;
    if (!candidates.get(dir)) candidates.set(dir, file.endsWith('.json') ? id : undefined);
  }
  for (const [dir, id] of candidates) {
    const meta = id && original(project, id);
    if (
      isObject(meta) &&
      typeof meta.dialect === 'string' &&
      !['postgres', 'postgresql'].includes(meta.dialect)
    )
      continue;
    roots.add(dir);
  }
  d.migrations = [...roots].sort();
}

export function releaseBase(project: Project, override: string | undefined, d: Discovery) {
  const custom = override ?? project.config.modules.migration?.base;
  if (custom !== undefined)
    requireConfig(
      /^[a-zA-Z0-9_][a-zA-Z0-9_./-]*$/.test(custom) && !custom.includes('..'),
      'Use a branch name, tag or commit ID for the release base.'
    );
  const refs = custom ? [custom] : ['refs/remotes/origin/prod', 'refs/heads/prod'];
  for (const ref of refs) {
    const sha = git(
      project,
      'rev-parse',
      '--verify',
      '--end-of-options',
      ref + '^{commit}'
    )?.trim();
    if (!sha) continue;
    const files = readTree(project, sha);
    oldRoots(project, files, d);
    return { sha, files };
  }
  if (d.migrations.length)
    throw new Problem(
      'NO_INPUT',
      'Release base ' +
        (custom ?? 'prod') +
        ' is unavailable. Prepare the local production ref or pass --base <commit> with --release.'
    );
}

function unchanged(text: string, hash: string) {
  const blob = createHash(hash.length === 40 ? 'sha1' : 'sha256');
  return (
    blob
      .update('blob ' + Buffer.byteLength(text) + '\0')
      .update(text)
      .digest('hex') === hash
  );
}

function appendOnly(project: Project, id: string, text: string) {
  const old = original(project, id);
  let next: unknown;
  try {
    next = JSON.parse(text);
  } catch {
    return false;
  }
  if (
    !isObject(old) ||
    !isObject(next) ||
    !Array.isArray(old.entries) ||
    !Array.isArray(next.entries)
  )
    return false;
  return isDeepStrictEqual(old, { ...next, entries: next.entries.slice(0, old.entries.length) });
}

function prefix(dir: string, path: string) {
  const match = /^(\d+)_/.exec(path.slice(dir.length + 1));
  return match ? BigInt(match[1]) : -1n;
}

export function protect(
  project: Project,
  dir: string,
  files: Set<string>,
  base: Baseline,
  emit: Emit
) {
  const existing = artifacts(dir, base.files.keys());
  let last = -1n;
  for (const file of existing) {
    const seq = prefix(dir, file);
    if (seq > last) last = seq;
    if (!files.has(file)) {
      emit('MIG003', point(file), 'Production migration artifact was removed.');
      continue;
    }
    const id = base.files.get(file)!;
    const text = project.text(file);
    const same = file === dir + journalPath ? appendOnly(project, id, text) : unchanged(text, id);
    if (!same)
      emit(
        'MIG003',
        point(file),
        'Production history was modified. Append a new migration instead.'
      );
  }
  const seen = new Set<bigint>();
  for (const file of [...files].sort()) {
    const order = prefix(dir, file);
    if (!file.endsWith('.sql') || existing.has(file) || order < 0) continue;
    if (order <= last || seen.has(order))
      emit(
        'MIG004',
        point(file),
        'New migration must have a unique prefix after the production history.'
      );
    seen.add(order);
  }
}
