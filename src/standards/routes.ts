import {
  key,
  plain,
  fn,
  walk,
  resolveValue,
  type Source,
  type Sources,
  type Value,
  type Call
} from './syntax.js';
import { contractCheck, schemas, type Contract } from './contract.js';
import type { Emit } from './check.js';
import type { Scope } from './discovery.js';

const methods = new Set(['get', 'post', 'put', 'patch', 'delete', 'all', 'route']);
type RouteEnv = {
  files: Sources;
  src: Source;
  emit: Emit;
  isController: boolean;
  visited: Set<Call>;
};

// Elysia 1 places options last. Elysia 2 places them before the handler.
function routeParts(src: Source, second: Value, third: Value) {
  const last = src.value(third);
  const v2 =
    third &&
    (fn(last) ||
      (src.value(second)?.type === 'ObjectExpression' && last?.type !== 'ObjectExpression'));
  return {
    handler: src.value(v2 ? third : second),
    options: third ? (v2 ? second : third) : undefined
  };
}

function register(env: RouteEnv, call: Call, base: Contract) {
  if (env.visited.has(call)) return;
  env.visited.add(call);
  const { files, src, emit } = env;
  const offset = key(call.callee) === 'route' ? 1 : 0;
  const [path, second, third] = call.arguments.slice(offset);
  if (!path || !second) return;
  const { handler, options } = routeParts(src, second, third);
  if (handler?.type === 'MemberExpression' && key(handler) === 'handler') return;
  if (!env.isController)
    emit('ELY001', src.at(path), 'Keep feature routes in src/routes/<feature>/index.ts.');
  const contract = schemas(files, src, options, base);
  contractCheck(files, { src, path, handler, contract }, emit);
}

function branch(env: RouteEnv, call: Call, base: Contract, method: string) {
  const args = call.arguments;
  const cb = fn(env.src.value(args.at(-1)));
  const options = args[method === 'group' ? 1 : 0];
  if (!cb) return method === 'guard' ? schemas(env.files, env.src, options, base) : base;
  if (env.visited.has(call)) return base;
  env.visited.add(call);
  const contract = options === args.at(-1) ? base : schemas(env.files, env.src, options, base);
  const param = cb.params[0];
  if (param?.type === 'Identifier') {
    walk(
      cb.body,
      (n) => {
        if (n.type === 'CallExpression') pipeline(env, n, param.name, contract);
      },
      true
    );
  }
  return base;
}

function steps(src: Source, start: Value, variable?: string) {
  const calls: Call[] = [];
  let current = plain(start);
  const seen = new Set<Value>();
  while (
    current?.type === 'CallExpression' &&
    current.callee.type === 'MemberExpression' &&
    !seen.has(current)
  ) {
    seen.add(current);
    calls.push(current);
    const object = plain(current.callee.object);
    current =
      object?.type === 'Identifier' && object.name === variable ? object : src.value(object);
  }
  return { calls: calls.reverse(), root: current };
}

function isApp(src: Source, root: Value) {
  if (root?.type !== 'NewExpression') return false;
  const sym = src.symbol(src.value(root.callee));
  return sym?.link.source === 'elysia' && ['default', 'Elysia'].includes(sym.imported);
}
function plugin(env: RouteEnv, arg: Value, base: Contract) {
  const { src, node } = resolveValue(env.files, env.src, arg);
  const { root, calls } = steps(src, node);
  if (!isApp(src, root)) return base;
  let config = base;
  for (const step of calls)
    if (key(step.callee) === 'guard' && step.arguments.length === 1)
      config = schemas(env.files, src, step.arguments[0], config);
  return config;
}

function pipeline(env: RouteEnv, call: Call, variable?: string, base: Contract = new Map()) {
  const { calls, root } = steps(env.src, call, variable);
  if (variable ? root?.type !== 'Identifier' || root.name !== variable : !isApp(env.src, root))
    return;
  let contract = base;
  for (const step of calls) {
    const method = key(step.callee) ?? '';
    if (methods.has(method)) register(env, step, contract);
    if (method === 'guard' || method === 'group') contract = branch(env, step, contract, method);
    if (method === 'use') contract = plugin(env, step.arguments[0], contract);
  }
}

export function checkRoutes(
  scope: Scope,
  files: Sources,
  emit: Emit,
  controller: (src: Source) => boolean
) {
  for (const src of scope.sources.values()) {
    const env: RouteEnv = { files, src, emit, isController: controller(src), visited: new Set() };
    for (const call of src.calls) {
      const method = key(call.callee) ?? '';
      if (
        (methods.has(method) || method === 'guard' || method === 'group') &&
        !env.visited.has(call)
      )
        pipeline(env, call);
    }
  }
}
