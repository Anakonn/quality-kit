import { posix as path } from 'node:path';
import { isObject, requireConfig } from '../core.js';
import { clean, local, read, safeRelative } from '../paths.js';
import type { Project } from '../project.js';
import { Source, key, prop, str, type Sources } from './syntax.js';

export interface Scope {
  root: string;
  sources: Sources;
  elysia: boolean;
  postgres: boolean;
  orm: boolean;
  schema: string;
}
export interface Discovery {
  scopes: Scope[];
  files: Sources;
  migrations: string[];
}
const configPattern = /(^|\/)drizzle\.config\.(?:[mc]?[tj]s|json)$/;
const extension = /\.[cm]?[jt]sx?$/;
export function stem(file: string) {
  return file.replace(extension, '');
}
export function within(file: string, dir: string) {
  return dir === '.' || file === dir || file.startsWith(dir + '/');
}
function roleRoots(project: Project, roots?: string[]) {
  return roots?.map((root) => {
    if (root === '.') return root;
    const dir = clean(root);
    local(project.root, dir, 'either');
    requireConfig(
      project.sources.some((f) => within(f, dir)) || project.metadata.some((f) => within(f, dir)),
      'Empty module root: ' + dir
    );
    return dir;
  });
}

function owner(file: string, roots: Set<string>) {
  let folder = path.dirname(file);
  while (folder !== '.' && !roots.has(folder)) folder = path.dirname(folder);
  return folder;
}

function userCode(file: string) {
  return !/(^|\/)(?:__tests__|test|tests|__fixtures__)(\/|$)|\.(?:test|spec|d)\.[cm]?[tj]sx?$|(^|\/)quality\.config\.[tj]s$/.test(
    file
  );
}
function appInstance(src: Source) {
  return src.constructors.some((n) => {
    const sym = src.symbol(src.value(n.callee));
    return (
      sym?.link.source === 'elysia' && !sym.types && ['Elysia', 'default'].includes(sym.imported)
    );
  });
}
function signals(src: Source) {
  const runtime = src.links.filter((l) => !l.types).map((l) => l.source);
  const postgres = runtime.some((n) => /^drizzle-orm\/pg-core(?:\/|$)/.test(n));
  const orm = runtime.some((n) =>
    /^drizzle-orm\/(?:node-postgres|postgres-js|neon-http|neon-serverless|pglite|vercel-postgres|bun-sql)(?:\/|$)/.test(
      n
    )
  );
  return { elysia: appInstance(src), postgres, orm };
}

function newScope(root: string, schema: string): Scope {
  return {
    root,
    sources: new Map(),
    elysia: false,
    postgres: false,
    orm: false,
    schema: path.join(root, clean(schema))
  };
}

function workspaceRoots(project: Project, extra: string[]) {
  const roots = new Set(['.', ...extra]);
  for (const f of project.metadata)
    if (path.basename(f) === 'package.json') roots.add(path.dirname(f));
  for (const f of project.sources) {
    const match = /^(.+)\/src\//.exec(f);
    if (match && !match[1].startsWith('src/')) roots.add(match[1]);
  }
  return roots;
}

function activate(
  project: Project,
  roots: Set<string>,
  scopes: Map<string, Scope>,
  cache: Sources
) {
  for (const f of project.sources) {
    if (!userCode(f) || configPattern.test(f)) continue;
    const text = project.text(f);
    if (!/(?:['"])(?:elysia['"]|drizzle-orm\/)/.test(text)) continue;
    const src = new Source(f, text);
    cache.set(f, src);
    const signal = signals(src);
    if (!signal.elysia && !signal.postgres && !signal.orm) continue;
    const root = owner(f, roots);
    const scope =
      scopes.get(root) ??
      newScope(root, project.config.modules.drizzle?.schema ?? 'src/libs/db/schema');
    scope.elysia ||= signal.elysia;
    scope.postgres ||= signal.postgres;
    scope.orm ||= signal.orm;
    scopes.set(root, scope);
  }
}

function configOutput(project: Project, file: string) {
  const text = project.text(file);
  const src = file.endsWith('.json')
    ? new Source('drizzle.config.ts', 'export default ' + text)
    : new Source(file, text);
  const target = src.value(src.defaultValue);
  const node = target?.type === 'CallExpression' ? src.value(target.arguments[0]) : target;
  const out = prop(node, 'out');
  const dir = str(src.value(out));
  const dialect = str(src.value(prop(node, 'dialect')));
  return { dir, dialect, dynamic: !!out && !dir };
}

function discoverOutput(
  project: Project,
  dbRoots: string[] | undefined,
  dirs: Set<string>,
  ignore: Set<string>
) {
  const override = project.config.modules.drizzle?.migrations;
  if (override) for (const r of dbRoots ?? ['.']) dirs.add(path.join(r, clean(override)));
  for (const file of [...project.sources, ...project.metadata].filter(
    (f) => configPattern.test(f) && userCode(f)
  )) {
    const { dir, dialect, dynamic } = configOutput(project, file);
    const root = path.dirname(file);
    const dest = path.join(root, clean(dir ?? override ?? 'drizzle'));
    if (dialect && !['postgresql', 'postgres'].includes(dialect)) {
      ignore.add(dest);
      continue;
    }
    requireConfig(
      !dynamic || override,
      'Set modules.drizzle.migrations for a dynamic out path in ' + file + '.'
    );
    if (dialect || dir || override) dirs.add(dest);
  }
}

// A bare <timestamp>_<name>/migration.sql is also a Prisma layout.
// Outside a declared output folder, require Drizzle metadata or the drizzle/ convention.
export function artifactRoot(file: string) {
  if (!userCode(file)) return;
  const metadata =
    /^(.+)\/(?:meta\/(?:_journal|\d+_snapshot)\.json|\d+_[^/]+\/snapshot\.json)$/.exec(file);
  if (metadata) return metadata[1];
  return /^((?:.+\/)?drizzle)\/\d+_[^/]+(?:\.sql|\/migration\.sql)$/.exec(file)?.[1];
}

function dialectAt(project: Project, file: string) {
  try {
    const data: unknown = JSON.parse(project.text(file));
    return isObject(data) && typeof data.dialect === 'string' ? data.dialect : undefined;
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    // Preserve malformed files for MIG001.
  }
}

function migrationDirs(project: Project, dbRoots: string[] | undefined) {
  const dirs = new Set<string>();
  const ignore = new Set<string>();
  discoverOutput(project, dbRoots, dirs, ignore);
  const postgres = new Set(dirs);
  for (const f of project.metadata) {
    const dir = artifactRoot(f);
    if (!dir) continue;
    if (f.endsWith('.json') && !postgres.has(dir)) {
      const dialect = dialectAt(project, f);
      if (dialect === 'postgres' || dialect === 'postgresql') postgres.add(dir);
      else if (dialect) ignore.add(dir);
    }
    dirs.add(dir);
  }
  return [...dirs].filter((d) => postgres.has(d) || !ignore.has(d)).sort();
}

export function discover(project: Project): Discovery {
  const { elysia, drizzle } = project.config.modules;
  const apiRoots = roleRoots(project, elysia?.roots),
    dbRoots = roleRoots(project, drizzle?.roots);
  const roots = workspaceRoots(project, [...(apiRoots ?? []), ...(dbRoots ?? [])]);
  const scopes = new Map<string, Scope>(),
    files: Sources = new Map();
  activate(project, roots, scopes, files);
  const migrations = migrationDirs(project, dbRoots);
  for (const s of scopes.values()) {
    if (s.elysia && apiRoots)
      requireConfig(
        apiRoots.includes(s.root),
        'Elysia used outside modules.elysia.roots: ' + s.root
      );
    if ((s.postgres || s.orm) && dbRoots)
      requireConfig(
        dbRoots.includes(s.root),
        'Drizzle used outside modules.drizzle.roots: ' + s.root
      );
  }
  if (dbRoots)
    for (const m of migrations)
      requireConfig(
        dbRoots.includes(owner(m, roots)),
        'Migration outside modules.drizzle.roots: ' + m
      );
  if (scopes.size) populate(project, roots, scopes, files);
  return { scopes: [...scopes.values()], files, migrations };
}

function populate(
  project: Project,
  roots: Set<string>,
  scopes: Map<string, Scope>,
  files: Sources
) {
  const paths = new Set(project.sources);
  const aliases = new Map<string, Alias[]>();
  for (const f of project.sources) {
    const scope = scopes.get(owner(f, roots));
    if (!scope || !userCode(f) || configPattern.test(f)) continue;
    const src = files.get(f) ?? new Source(f, project.text(f));
    files.set(f, src);
    scope.sources.set(f, src);
    if (!aliases.has(scope.root)) aliases.set(scope.root, readAliases(project, scope.root));
    for (const link of src.links)
      link.target = resolvePath(paths, f, link.source, aliases.get(scope.root)!);
  }
}

type Alias = { pattern: string; targets: string[] };
function readAliases(project: Project, root: string): Alias[] {
  const configs = [path.join(root, 'tsconfig.json'), 'tsconfig.json'];
  const file = configs.find((f) => project.metadata.includes(f));
  if (!file) return [];
  const src = new Source('tsconfig.ts', 'export default ' + read(project.root, file));
  const opts = prop(src.defaultValue, 'compilerOptions');
  const base = path.join(path.dirname(file), str(prop(opts, 'baseUrl')) ?? '');
  const paths = prop(opts, 'paths');
  if (paths?.type !== 'ObjectExpression') return [];
  const result: Alias[] = [];
  for (const p of paths.properties) {
    if (p.type !== 'Property' || p.value.type !== 'ArrayExpression') continue;
    const pattern = key(p.key);
    const targets = p.value.elements.map(str).flatMap((v) => (v ? [path.join(base, v)] : []));
    if (pattern && targets.length) result.push({ pattern, targets });
  }
  return result.sort((a, b) => b.pattern.length - a.pattern.length);
}

function candidates(file: string, request: string, aliases: Alias[]) {
  if (request.startsWith('.')) return [path.join(path.dirname(file), request)];
  for (const { pattern, targets } of aliases) {
    if (pattern === request) return targets;
    const [start, end] = pattern.split('*');
    if (end === undefined || !request.startsWith(start) || !request.endsWith(end)) continue;
    const value = request.slice(start.length, request.length - end.length);
    return targets.map((t) => path.normalize(t.replace('*', value)));
  }
  return [];
}
function resolvePath(paths: Set<string>, file: string, request: string, aliases: Alias[]) {
  for (const name of candidates(file, request, aliases)) {
    if (!safeRelative(name)) continue;
    if (paths.has(name)) return name;
    for (const base of [stem(name), name + '/index'])
      for (const ext of ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'])
        if (paths.has(base + '.' + ext)) return base + '.' + ext;
  }
}

export function describe(d: Discovery) {
  return {
    elysia: d.scopes.filter((s) => s.elysia).map((s) => s.root),
    drizzle: d.scopes.filter((s) => s.postgres || s.orm).map((s) => s.root),
    migration: d.migrations
  };
}
