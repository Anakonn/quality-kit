import type { Location } from '../index.js';
import type { Emit } from './check.js';
import { within, type Scope } from './discovery.js';
import {
  chain,
  fn,
  key,
  openObject,
  plain,
  prop,
  resolveValue,
  str,
  type Call,
  type Source,
  type Sources,
  type Value
} from './syntax.js';

function pg(src: Source, call: Call) {
  const sym = src.symbol(call.callee);
  if (sym && !sym.types && /^drizzle-orm\/pg-core(?:\/|$)/.test(sym.link.source))
    return sym.imported;
}
function isTable(src: Source, call: Call) {
  if (pg(src, call) === 'pgTable') return true;
  if (call.callee.type === 'MemberExpression' && key(call.callee) === 'table') {
    const schema = src.value(call.callee.object);
    return schema?.type === 'CallExpression' && pg(src, schema) === 'pgSchema';
  }
  const creator = src.value(call.callee);
  return creator?.type === 'CallExpression' && pg(src, creator) === 'pgTableCreator';
}

function identifier(name: string | undefined, at: Location, emit: Emit) {
  if (name === undefined) return;
  if (!/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(name))
    emit('DRZ002', at, 'Use a snake_case database identifier.');
  if (Buffer.byteLength(name) > 63) emit('DRZ006', at, 'PostgreSQL identifier exceeds 63 bytes.');
}

function explicit(src: Source, call: Call, emit: Emit) {
  const value = src.value(call.arguments[0]);
  if (!value || value.type === 'ObjectExpression' || key(value) === 'undefined')
    emit('DRZ002', src.at(call), 'Declare the database name explicitly.');
  const name = str(value);
  identifier(name, src.at(call), emit);
  return name;
}

function hasInitialDefault(src: Source, calls: Map<string, Call>) {
  if (calls.has('defaultNow')) return true;
  const arg = src.value(calls.get('default')?.arguments[0]);
  return !!arg && key(arg) !== 'undefined' && !(arg.type === 'Literal' && arg.value === null);
}

function timestamp(
  src: Source,
  call: Call,
  kind: string,
  calls: Map<string, Call>,
  name: string,
  emit: Emit
) {
  if (!name.endsWith('_at')) return;
  if (['created_at', 'updated_at'].includes(name) && !hasInitialDefault(src, calls))
    emit('DRZ004', src.at(call));
  if (kind === 'custom') return;
  const config = src.value(call.arguments[1]);
  const tz = src.value(prop(config, 'withTimezone'));
  const missing =
    !config ||
    key(config) === 'undefined' ||
    key(tz) === 'undefined' ||
    (!tz && !openObject(config));
  if (kind !== 'timestamp' || missing || (tz?.type === 'Literal' && tz.value !== true))
    emit('DRZ003', src.at(call));
}

function policy(src: Source, call: Call, action: Value, required: boolean, emit: Emit) {
  const value = src.value(action);
  if (!value || key(value) === 'undefined' || (value.type === 'Literal' && !value.value))
    emit('DRZ005', src.at(call), 'Missing explicit onDelete policy.');
  else if (str(value) === 'set null' && required)
    emit('DRZ005', src.at(call), 'SET NULL targets a required column.');
}

function columns(files: Sources, source: Source, node: Value, depth = 0) {
  const result = new Map<string, { src: Source; value: Value; at: Location }>();
  if (depth > 12) return result;
  const { src, node: object } = resolveValue(files, source, node);
  if (object?.type !== 'ObjectExpression') return result;
  for (const p of object.properties) {
    if (p.type === 'SpreadElement') {
      for (const [name, col] of columns(files, src, p.argument, depth + 1)) result.set(name, col);
    } else if (!p.computed) {
      const name = key(p.key);
      if (name) result.set(name, { src, value: p.value, at: src.at(p.key) });
    }
  }
  return result;
}

function builder(src: Source, call: Call, helper?: string) {
  const method = pg(src, call);
  if (method) return method;
  if (call.callee.type === 'MemberExpression' && helper && key(call.callee.object) === helper)
    return key(call.callee);
  const kind = src.value(call.callee);
  if (kind?.type === 'CallExpression' && ['pgEnum', 'customType'].includes(pg(src, kind) ?? ''))
    return 'custom';
}
function tableColumns(src: Source, table: Call, files: Sources, emit: Emit) {
  const definition = src.value(table.arguments[1]);
  const factory = fn(definition);
  const helper = key(factory?.params[0]);
  const required = new Set<string>();
  const refs = new Map<string, { src: Source; ref: Call }>();
  for (const [field, col] of columns(files, src, returnedValue(factory?.body) ?? definition)) {
    const { src: owner, node } = resolveValue(files, col.src, col.value);
    const getBuilder = (call: Call) => builder(owner, call, helper);
    const { base, calls } = chain(node, (c) => !!getBuilder(c));
    if (base?.type !== 'CallExpression') continue;
    const kind = getBuilder(base);
    if (!kind) continue;
    if (!/^[a-z][a-zA-Z0-9]*$/.test(field))
      emit('DRZ002', col.at, 'Use a camelCase column property.');
    const name = explicit(owner, base, emit);
    if (name) timestamp(owner, base, kind, calls, name, emit);
    if (calls.has('notNull') || calls.has('primaryKey') || kind.endsWith('serial'))
      required.add(field);
    const ref = calls.get('references');
    if (ref) refs.set(field, { src: owner, ref });
    identifier(str(calls.get('unique')?.arguments[0]), owner.at(base), emit);
  }
  return { required, refs };
}

function returnedValue(body: Value) {
  if (body?.type !== 'BlockStatement') return body;
  for (const item of body.body) if (item.type === 'ReturnStatement') return item.argument;
}

function extras(table: Call, src: Source) {
  const defs = src.value(returnedValue(fn(src.value(table.arguments[2]))?.body));
  if (defs?.type === 'ArrayExpression') return defs.elements;
  if (defs?.type === 'ObjectExpression')
    return defs.properties.map((p) => (p.type === 'Property' ? p.value : null));
  return [];
}

function extraColumns(obj: Value) {
  const cols = prop(obj, 'columns');
  if (cols?.type !== 'ArrayExpression') return [];
  return cols.elements.flatMap((c) => (c?.type === 'MemberExpression' ? [key(c) ?? ''] : []));
}

function tableConstraints(src: Source, table: Call, emit: Emit) {
  return extras(table, src).flatMap((n) => {
    const { base, calls } = chain(src.value(n), (c) => !!pg(src, c));
    if (base?.type !== 'CallExpression') return [];
    const kind = pg(src, base);
    if (!kind) return [];
    const arg = src.value(base.arguments[0]);
    identifier(str(prop(arg, 'name') ?? arg), src.at(base), emit);
    return [{ kind, base, calls, columns: extraColumns(arg) }];
  });
}

// Only compare simple, fully known indexes. SQL expressions and conditional indexes
// must be compared by a reviewer with the complete predicate and operator context.
function indexKey(kind: string, calls: Map<string, Call>) {
  if (!['index', 'uniqueIndex'].includes(kind) || calls.size !== 1) return;
  const op = calls.get('on') ?? calls.get('using');
  if (!op) return;
  const args = op.arguments.slice();
  const method = calls.has('using') ? str(args.shift()) : 'btree';
  if (!method || !args.length) return;
  const names: string[] = [];
  for (const arg of args) {
    const n = plain(arg);
    if (n?.type !== 'MemberExpression' || n.computed || n.object.type !== 'Identifier') return;
    names.push(n.object.name + '.' + n.property.name);
  }
  return JSON.stringify([kind, method, names]);
}

function inspectTable(src: Source, table: Call, files: Sources, emit: Emit) {
  explicit(src, table, emit);
  const { required, refs } = tableColumns(src, table, files, emit);
  const indexes = new Map<string, Location>();
  const defs = tableConstraints(src, table, emit);
  for (const def of defs)
    if (def.kind === 'primaryKey') for (const col of def.columns) required.add(col);
  for (const [name, { src: owner, ref }] of refs) {
    const options = owner.value(ref.arguments[1]);
    const action = prop(options, 'onDelete');
    if (!options || !openObject(options) || action)
      policy(owner, ref, action, required.has(name), emit);
  }
  for (const def of defs) {
    if (def.kind === 'foreignKey')
      policy(
        src,
        def.base,
        def.calls.get('onDelete')?.arguments[0],
        def.columns.some((c) => required.has(c)),
        emit
      );
    const index = indexKey(def.kind, def.calls);
    if (!index) continue;
    const previous = indexes.get(index);
    if (previous)
      emit('DRZ006', src.at(def.base), 'Duplicate index definition on this table.', [previous]);
    else indexes.set(index, src.at(def.base));
  }
}

export function drizzle(scopes: Scope[], files: Sources, emit: Emit) {
  for (const scope of scopes)
    for (const src of scope.sources.values()) {
      for (const call of src.calls) {
        if (
          ['pgSchema', 'pgEnum', 'pgSequence', 'pgView', 'pgMaterializedView'].includes(
            pg(src, call) ?? ''
          )
        )
          identifier(str(src.value(call.arguments[0])), src.at(call), emit);
        if (!isTable(src, call)) continue;
        if (!within(src.file, scope.schema))
          emit('DRZ001', src.at(call), 'Declare PostgreSQL tables under ' + scope.schema + '.');
        inspectTable(src, call, files, emit);
      }
    }
}
