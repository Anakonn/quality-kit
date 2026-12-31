import { isUtf8 } from 'node:buffer';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import picomatch from 'picomatch';
import { Problem, requireConfig, valid } from './core.js';

const blocked = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.svelte-kit',
  '.astro',
  '.wrangler',
  'tmp',
  '.generated',
  '.runtime',
  '.wtmp'
]);
export const defaultGlob = '**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}';

export function rootOf(input: string): string {
  try {
    const root = realpathSync(input);
    if (lstatSync(root).isDirectory()) return root;
  } catch {
    /* Avoid returning absolute paths. */
  }
  throw new Problem('NO_INPUT', 'Project root must be a readable directory.');
}

export function safeRelative(path: string): boolean {
  return (
    path.trim().length > 0 &&
    !/^(?:\/|[a-z]:)|[\\\p{Cc}]/iu.test(path) &&
    !path.split('/').includes('..')
  );
}
export function clean(path: string): string {
  requireConfig(
    safeRelative(path) && !path.startsWith('!'),
    'Use positive root-relative paths without parent segments.'
  );
  const result = path
    .split('/')
    .filter((p) => p !== '.' && p !== '')
    .join('/');
  requireConfig(result.length > 0 && !result.startsWith('!'), 'Invalid relative path.');
  return result;
}

/** Check every component, including broken links, before opening an explicit input. */
export function local(root: string, path: string, kind: 'file' | 'either' = 'file'): string {
  const parts = clean(path).split('/');
  let current = root;
  for (const part of parts) {
    current = join(current, part);
    const stat = lstatSync(current, { throwIfNoEntry: false });
    if (!stat) throw new Problem('NO_INPUT', 'Missing input: ' + path);
    requireConfig(
      !stat.isSymbolicLink(),
      'Symbolic links are not supported for explicit inputs: ' + path
    );
  }
  const stat = lstatSync(current);
  requireConfig(
    stat.isFile() || (kind === 'either' && stat.isDirectory()),
    'Invalid input type: ' + path
  );
  return current;
}

export function read(root: string, path: string): string {
  const bytes = readFileSync(local(root, path));
  if (!isUtf8(bytes)) throw new Problem('IO', 'Expected UTF-8 input: ' + path);
  return bytes.toString('utf8');
}

export function scan(
  root: string,
  directory = '',
  ruleFiles = false,
  metadata?: string[]
): string[] {
  const list: string[] = [];
  for (const child of readdirSync(join(root, directory), { withFileTypes: true })) {
    const name = directory ? directory + '/' + child.name : child.name;
    if (child.isSymbolicLink()) {
      requireConfig(!ruleFiles, 'Symbolic links are not supported in rule directories.');
    } else if (child.isDirectory() && !blocked.has(child.name) && name !== 'artifacts/packages') {
      list.push(...scan(root, name, ruleFiles, metadata));
    } else if (
      child.isFile() &&
      (ruleFiles ? /\.ya?ml$/i : /\.(?:[mc]?[tj]s|[tj]sx)$/).test(child.name)
    ) {
      requireConfig(safeRelative(name), 'Unsupported file name.');
      list.push(name);
    } else if (
      metadata &&
      child.isFile() &&
      /^(?:package\.json|tsconfig\.json|drizzle\.config\.json|.*\.sql|(?:.*_)?snapshot\.json|_journal\.json)$/.test(
        child.name
      )
    ) {
      requireConfig(safeRelative(name), 'Unsupported file name.');
      metadata.push(name);
    }
  }
  return list.sort();
}

export function matcher(globs: string[]): (file: string) => boolean {
  if (!globs.length) return () => false;
  const patterns = globs.map(clean);
  try {
    return picomatch(patterns, {
      dot: true,
      nonegate: true,
      noext: true,
      nocase: false,
      strictBrackets: true
    });
  } catch {
    throw new Problem('CONFIG', 'Invalid file glob.');
  }
}

export function reportPath(root: string, value: unknown): string {
  valid(typeof value === 'string' && !value.includes('\0'));
  const path = relative(root, resolve(root, value));
  valid(safeRelative(path), 'Engine reported a path outside the project.');
  return path;
}

export function packageData(root: string): Record<string, unknown> {
  if (!existsSync(join(root, 'package.json'))) return {};
  const contents = read(root, 'package.json');
  try {
    const data: unknown = JSON.parse(contents);
    if (data && typeof data === 'object' && !Array.isArray(data))
      return data as Record<string, unknown>;
  } catch {
    /* handled below */
  }
  throw new Problem('CONFIG', 'Invalid package.json.');
}
