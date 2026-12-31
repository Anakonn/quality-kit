import { posix as path } from 'node:path';
import type { Node } from 'oxc-parser';
import { point } from '../core.js';
import type { Emit } from './check.js';
import { stem, type Scope } from './discovery.js';
import { key, walk, resolveExport, type Source, type Sources, type Link } from './syntax.js';
import { checkRoutes } from './routes.js';

function feature(file: string) {
  const match = /^(.*\/src\/routes\/|src\/routes\/)([^/]+)\/(.+)$/.exec(stem(file));
  return match && { id: match[1] + match[2], part: match[3] };
}
function controller(src: Source) {
  return feature(src.file)?.part === 'index';
}
function directDb(src: Source, link: Link, files: Sources) {
  if (link.types) return false;
  const request = stem(link.target ?? link.source);
  if (/(?:^|\/)(?:repository|db(?:\/index)?)$/.test(request)) return true;
  if (
    /^(?:drizzle-orm\/(?:postgres-js|node-postgres|neon-http|neon-serverless|pglite|bun-sql|vercel-postgres)|pg|postgres)$/.test(
      request
    )
  )
    return true;
  const other = link.target && files.get(link.target);
  if (!other) return false;
  // A service may own a private client. Only the imported binding crosses this boundary.
  for (const item of src.names.values()) {
    if (item.types || item.link !== link) continue;
    const ref = resolveExport(files, other, item.imported);
    if (ref.node?.type !== 'CallExpression') continue;
    const ctor = ref.src.symbol(ref.node.callee);
    if (ctor?.imported === 'drizzle' && ctor.link.source.startsWith('drizzle-orm/')) return true;
  }
  return false;
}

function contextType(src: Source, n: Node) {
  if (n.type !== 'TSTypeReference') return false;
  const target = n.typeName;
  if (target.type === 'TSQualifiedName' && target.left.type === 'Identifier') {
    const alias = src.names.get(target.left.name);
    return (
      alias?.link.source === 'elysia' && alias.imported === '*' && target.right.name === 'Context'
    );
  }
  const sym = src.symbol(target);
  return sym?.link.source === 'elysia' && sym.imported === 'Context';
}

function checkContext(src: Source, emit: Emit) {
  walk(src.program, (node) => {
    if (
      node.type !== 'FunctionDeclaration' &&
      node.type !== 'FunctionExpression' &&
      node.type !== 'ArrowFunctionExpression'
    )
      return;
    for (const arg of node.params) {
      if (!('typeAnnotation' in arg)) continue;
      const type = arg.typeAnnotation?.typeAnnotation;
      if (type && contextType(src, type)) emit('ELY003', src.at(arg));
    }
  });
}

function entry(scope: Scope, emit: Emit) {
  const names = new Set([...scope.sources.keys()].map(stem));
  for (const role of ['index', 'app']) {
    const file = path.join(scope.root, 'src', role);
    if (!names.has(file))
      emit('ELY001', point(file + '.ts'), 'Missing Elysia ' + role + ' module.');
  }
  for (const src of scope.sources.values()) {
    const own = feature(src.file);
    if (
      own &&
      ['model', 'service', 'repository'].includes(own.part) &&
      !names.has(own.id + '/index')
    )
      emit('ELY001', src.at(), 'Feature is missing its index controller.');
  }
}

function dependencies(src: Source, files: Sources, emit: Emit) {
  const own = feature(src.file);
  if (!own) return;
  if (own.part === 'service') checkContext(src, emit);
  for (const link of src.links) {
    const other = link.target && feature(link.target);
    if (other && other.id !== own.id && !['service', 'model'].includes(other.part)) {
      emit('ELY004', src.at(link.at), 'Use another feature through its public service or model.');
    }
    if (['index', 'model'].includes(own.part) && directDb(src, link, files))
      emit('ELY002', src.at(link.at));
  }
}

// Runtime import graph. Report only cycles spanning distinct features, even via shared files.
function cycles(files: Sources, emit: Emit) {
  const active = new Map<string, number>(),
    done = new Set<string>();
  const stack: Source[] = [];
  function visit(src: Source) {
    if (done.has(src.file)) return;
    active.set(src.file, stack.length);
    stack.push(src);
    for (const edge of src.links) {
      const child = !edge.types && edge.target && files.get(edge.target);
      if (!child) continue;
      const index = active.get(child.file);
      if (index === undefined) visit(child);
      else {
        const path = stack.slice(index);
        const features = new Set(path.map((s) => feature(s.file)?.id).filter(Boolean));
        if (features.size > 1)
          emit(
            'ELY004',
            src.at(edge.at),
            'Runtime import cycle across features.',
            path.map((s) => s.at())
          );
      }
    }
    stack.pop();
    active.delete(src.file);
    done.add(src.file);
  }
  for (const src of files.values()) visit(src);
}

export function elysia(apps: Scope[], files: Sources, emit: Emit) {
  for (const scope of apps) {
    entry(scope, emit);
    for (const src of scope.sources.values()) {
      dependencies(src, files, emit);
      if (
        stem(src.file) === path.join(scope.root, 'src/app') &&
        src.calls.some((c) => key(c.callee) === 'listen')
      )
        emit(
          'ELY001',
          src.at(),
          'Start the listener from the runtime entry, outside app assembly.'
        );
    }
    checkRoutes(scope, files, emit, controller);
    cycles(scope.sources, emit);
  }
}
