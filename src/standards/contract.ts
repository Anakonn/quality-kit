import {
  type Source,
  type Sources,
  type Value,
  fn,
  key,
  walk,
  plain,
  str,
  prop,
  openObject,
  resolveValue
} from './syntax.js';
import { exposes } from './exposure.js';
import type { Emit } from './check.js';

type Field = { src: Source; node: Value; inherited?: Field };
export type Contract = Map<string, Field>;
const inputs = ['body', 'query', 'params'];
const fields = [...inputs, 'response'];

export function schemas(files: Sources, src: Source, options: Value, base: Contract): Contract {
  const contract = new Map(base);
  if (!options) return contract;
  const obj = resolveValue(files, src, options);
  if (openObject(obj.node)) contract.set('?', obj);
  for (const name of fields) {
    const v = prop(obj.node, name);
    if (!v || key(v) === 'undefined' || (v.type === 'Literal' && v.value === null)) continue;
    const resolved = resolveValue(files, obj.src, v);
    contract.set(name, {
      ...resolved,
      inherited: name === 'response' ? base.get(name) : undefined
    });
  }
  return contract;
}

function methods(src: Source, callee: Value) {
  if (callee?.type === 'MemberExpression') {
    const owner = src.symbol(callee.object);
    return owner?.link.target && /\/service\.[^.]+$/.test(owner.link.target);
  }
  return false;
}

const queryMethods = new Set([
  'select',
  'selectDistinct',
  'selectDistinctOn',
  'insert',
  'update',
  'delete',
  'execute',
  'transaction',
  '$count',
  'query'
]);

function contextProperty(param: Value, receiver: Value) {
  if (param?.type === 'ObjectPattern' && receiver?.type === 'Identifier') {
    for (const p of param.properties) {
      if (p.type === 'Property' && key(p.value) === receiver.name) return key(p.key);
    }
  }
  if (
    param?.type === 'Identifier' &&
    receiver?.type === 'MemberExpression' &&
    receiver.object.type === 'Identifier' &&
    receiver.object.name === param.name
  )
    return key(receiver);
}

function contextClient(param: Value, receiver: Value, method: string) {
  const property = contextProperty(param, receiver);
  return property === 'repository' || (property === 'db' && queryMethods.has(method));
}

function injectedAccess(src: Source, action: ReturnType<typeof fn>, emit: Emit) {
  const param = action?.params[0];
  if (!param) return;
  walk(
    action?.body,
    (n) => {
      if (n.type !== 'CallExpression') return;
      let callee = plain(n.callee);
      while (callee?.type === 'MemberExpression') {
        if (contextClient(param, callee.object, key(callee) ?? '')) {
          emit('ELY002', src.at(n), 'Move database calls on the request context into a service.');
          return;
        }
        callee = plain(callee.object);
      }
    },
    true
  );
}

function argumentsUsed(src: Source, handler: Value, emit: Emit) {
  const action = fn(handler);
  injectedAccess(src, action, emit);
  const first = action?.params[0];
  const used = new Set<string>();
  if (first?.type === 'ObjectPattern') {
    for (const p of first.properties)
      if (p.type === 'Property' && inputs.includes(key(p.key) ?? '')) used.add(key(p.key)!);
  }
  if (first?.type !== 'Identifier') return used;
  walk(action?.body, (n) => {
    if (
      n.type === 'MemberExpression' &&
      key(n.object) === first.name &&
      inputs.includes(key(n) ?? '')
    )
      used.add(key(n)!);
    if (
      n.type !== 'CallExpression' ||
      !n.arguments.some((arg) => arg.type === 'Identifier' && arg.name === first.name)
    )
      return;
    const owner = src.symbol(n.callee);
    if (methods(src, n.callee) || owner?.link.target?.match(/\/service\.[^.]+$/))
      emit('ELY003', src.at(n));
  });
  return used;
}

function results(handler: Value) {
  const action = fn(handler);
  if (!action) return [handler];
  if (action.generator) return [];
  if (action.body?.type !== 'BlockStatement') return [action.body];
  const values: Value[] = [];
  walk(
    action.body,
    (n) => {
      if (n.type === 'ReturnStatement') values.push(n.argument);
    },
    true
  );
  return values;
}

function statusCode(n: Value) {
  if (n?.type !== 'CallExpression' || key(n.callee) !== 'status') return;
  const code = str(n.arguments[0]);
  if (code && /^\d{3}$/.test(code)) return code;
}

function jsonShape(input: Value): boolean {
  const n = plain(input);
  if (!n) return false;
  if (n.type === 'ConditionalExpression') return jsonShape(n.consequent) || jsonShape(n.alternate);
  if (n.type === 'AwaitExpression') return jsonShape(n.argument);
  if (n.type === 'ObjectExpression' || n.type === 'ArrayExpression') return true;
  if (n.type === 'CallExpression') {
    if (['redirect', 'file', 'stream', 'sse'].includes(key(n.callee) ?? '')) return false;
    if (key(n.callee) === 'status') return jsonShape(n.arguments[1]);
    if (
      n.callee.type === 'MemberExpression' &&
      (key(n.callee.object) === 'Response' || key(n.callee) === 'handler')
    )
      return false;
    return true;
  }
  if (n.type === 'Identifier') return !['undefined', 'Response'].includes(n.name);
  return n.type === 'MemberExpression';
}

function resultCodes(input: Value, codes: Set<string>) {
  const n = plain(input);
  if (n?.type === 'ConditionalExpression') {
    resultCodes(n.consequent, codes);
    resultCodes(n.alternate, codes);
    return;
  }
  if (n?.type === 'AwaitExpression') return resultCodes(n.argument, codes);
  if (jsonShape(n)) codes.add(statusCode(n) ?? '200');
}

function returns(handler: Value) {
  const codes = new Set<string>();
  // An imported handler may be owned by a library. Inspect only visible handler bodies and literal JSON.
  if (fn(handler) || handler?.type === 'ObjectExpression' || handler?.type === 'ArrayExpression')
    for (const item of results(handler)) resultCodes(item, codes);
  // With set.status the implicit success code may differ by return path.
  let implicit = false;
  if (codes.has('200'))
    walk(
      fn(handler)?.body,
      (n) => {
        if (
          n.type === 'AssignmentExpression' &&
          n.left.type === 'MemberExpression' &&
          key(n.left) === 'status' &&
          key(n.left.object) === 'set'
        )
          implicit = true;
      },
      true
    );
  const json = codes.size > 0;
  if (implicit) codes.delete('200');
  return { codes, json };
}

function statusKeys(schema: Value) {
  if (
    schema?.type === 'CallExpression' &&
    schema.callee.type === 'MemberExpression' &&
    ['t', 'z', 'Type'].includes(key(schema.callee.object) ?? '')
  )
    return ['200'];
  if (schema?.type !== 'ObjectExpression' || openObject(schema)) return;
  const keys = schema.properties.flatMap((p) => (p.type === 'Property' ? [key(p.key) ?? ''] : []));
  if (keys.length && !keys.some((k) => /^\d{3}$/.test(k))) return;
  return keys;
}

function missingStatus(response: Field, codes: Set<string>) {
  const missing = new Set(codes);
  let field: Field | undefined = response;
  while (field) {
    const keys = statusKeys(field.node);
    if (!keys) return [];
    for (const name of keys) missing.delete(name);
    field = field.inherited;
  }
  return [...missing];
}

type RouteInput = { src: Source; path: Value; handler: Value; contract: Contract };
export function contractCheck(files: Sources, route: RouteInput, emit: Emit) {
  const { src, path, handler, contract } = route;
  const at = src.at(path ?? undefined);
  const used = argumentsUsed(src, handler, emit);
  if (/\/:\w+/.test(str(path) ?? '')) used.add('params');
  checkExposure(files, contract, emit, at);
  const { json, codes } = returns(handler);
  if (!json) return;
  used.add('response');
  const missing = [...used].filter((k) => !contract.has(k));
  const response = contract.get('response');
  if (response) missing.push(...missingStatus(response, codes).map((c) => 'response ' + c));
  if (missing.length && !contract.has('?'))
    emit('ELY005', at, 'Missing API schema: ' + missing.join(', ') + '.');
}

function checkExposure(
  files: Sources,
  contract: Contract,
  emit: Emit,
  at: ReturnType<Source['at']>
) {
  for (const name of fields) {
    const field = contract.get(name);
    if (field && exposes(files, field.src, field.node))
      emit('ELY006', at, 'Select API fields for ' + name + ' explicitly.');
  }
}
