import { parseSync, Visitor, type CallExpression, type Node, type Span } from 'oxc-parser';
import { point, Problem } from '../core.js';

export type Value = Node | null | undefined;
export type Call = CallExpression;
export type Link = {
  at: Span;
  source: string;
  target?: string;
  types: boolean;
};

export function plain(node: Value): Value {
  while (
    node &&
    (node.type === 'TSAsExpression' ||
      node.type === 'TSSatisfiesExpression' ||
      node.type === 'TSNonNullExpression' ||
      node.type === 'ParenthesizedExpression' ||
      node.type === 'TSTypeAssertion' ||
      node.type === 'ChainExpression')
  )
    node = node.expression;
  return node;
}

export function str(value: Value) {
  const n = plain(value);
  if (n?.type === 'Literal' && (typeof n.value === 'string' || typeof n.value === 'number'))
    return String(n.value);
  if (n?.type === 'TemplateLiteral' && !n.expressions.length)
    return n.quasis[0].value.cooked ?? undefined;
  return undefined;
}

export function key(node: Value): string | undefined {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type === 'MemberExpression')
    return node.computed ? str(node.property) : key(node.property);
  return str(node);
}

export function prop(obj: Value, name: string): Value {
  const node = plain(obj);
  if (node?.type !== 'ObjectExpression') return;
  for (const p of node.properties)
    if (p.type === 'Property' && !p.computed && key(p.key) === name) return plain(p.value);
}

export function openObject(node: Value): boolean {
  return (
    node?.type !== 'ObjectExpression' ||
    node.properties.some((p) => p.type === 'SpreadElement' || p.computed)
  );
}

export function chain(node: Value, stop?: (call: Call) => boolean) {
  const calls = new Map<string, Call>();
  let base = plain(node);
  while (
    base?.type === 'CallExpression' &&
    base.callee.type === 'MemberExpression' &&
    !stop?.(base)
  ) {
    const method = key(base.callee);
    if (method && !calls.has(method)) calls.set(method, base);
    base = plain(base.callee.object);
  }
  return { calls, base };
}

export function fn(node: Value) {
  if (
    node?.type === 'ArrowFunctionExpression' ||
    node?.type === 'FunctionExpression' ||
    node?.type === 'FunctionDeclaration'
  )
    return node;
}

export function walk(node: Value, visit: (n: Node) => void, scoped = false) {
  if (!node || (scoped && fn(node))) return;
  visit(node);
  for (const [name, value] of Object.entries(node)) {
    if (name === 'parent') continue;
    if (Array.isArray(value)) {
      for (const child of value) if (child?.type) walk(child, visit, scoped);
    } else if (value && typeof value === 'object' && 'type' in value)
      walk(value as Node, visit, scoped);
  }
}

export class Source {
  readonly links: Link[] = [];
  readonly names = new Map<string, { imported: string; link: Link; types: boolean }>();
  readonly bindings = new Map<string, Node>();
  readonly exports = new Map<string, string>();
  readonly reexports = new Map<string, { link: Link; imported: string }>();
  readonly calls: Call[] = [];
  readonly constructors: Extract<Node, { type: 'NewExpression' }>[] = [];
  readonly defaultValue: Value;
  readonly program;
  private readonly lines = [0];

  constructor(
    readonly file: string,
    readonly text: string
  ) {
    const { program, errors } = parseSync(file, text);
    if (errors.length) throw new Problem('CONFIG', 'Cannot parse module source: ' + file);
    this.program = program;
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') this.lines.push(i + 1);
    for (const item of program.body) {
      if (item.type === 'ImportDeclaration') this.imports(item);
      if (item.type === 'ExportNamedDeclaration' || item.type === 'ExportAllDeclaration')
        this.outbound(item);
      if (item.type === 'ExportDefaultDeclaration') this.defaultValue = item.declaration;
      this.bind(item.type === 'ExportNamedDeclaration' ? item.declaration : item);
    }
    new Visitor({
      CallExpression: (n) => this.calls.push(n),
      NewExpression: (n) => this.constructors.push(n),
      ImportExpression: (n) => {
        const source = str(n.source);
        if (source) this.links.push({ at: n, source, types: false });
      }
    }).visit(program);
  }

  at(node?: Span) {
    if (!node) return point(this.file);
    let lo = 0,
      hi = this.lines.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.lines[mid] <= node.start) lo = mid;
      else hi = mid;
    }
    return point(this.file, lo + 1, node.start - this.lines[lo] + 1);
  }

  value(node: Value): Value {
    let n = plain(node);
    for (let i = 0; i < 10 && n?.type === 'Identifier' && this.bindings.has(n.name); i++)
      n = plain(this.bindings.get(n.name));
    return n;
  }

  symbol(node: Value) {
    const n = plain(node);
    if (n?.type === 'Identifier') return this.names.get(n.name);
    if (n?.type !== 'MemberExpression' || n.object.type !== 'Identifier') return;
    const name = this.names.get(n.object.name);
    if (name?.imported === '*') return { ...name, imported: key(n) ?? '' };
  }

  private bind(item: Value) {
    if (item?.type === 'FunctionDeclaration' && item.id) this.bindings.set(item.id.name, item);
    if (item?.type !== 'VariableDeclaration' || item.kind !== 'const') return;
    for (const d of item.declarations)
      if (d.id.type === 'Identifier' && d.init) this.bindings.set(d.id.name, d.init);
  }

  private imports(item: Extract<Node, { type: 'ImportDeclaration' }>) {
    const types =
      item.importKind === 'type' ||
      (item.specifiers.length > 0 &&
        item.specifiers.every((s) => s.type === 'ImportSpecifier' && s.importKind === 'type'));
    const link = { source: item.source.value, at: item, types };
    this.links.push(link);
    for (const s of item.specifiers) {
      const imported =
        s.type === 'ImportSpecifier'
          ? key(s.imported)!
          : s.type === 'ImportDefaultSpecifier'
            ? 'default'
            : '*';
      this.names.set(s.local.name, {
        imported,
        link,
        types: types || (s.type === 'ImportSpecifier' && s.importKind === 'type')
      });
    }
  }

  private outbound(
    item: Extract<Node, { type: 'ExportNamedDeclaration' | 'ExportAllDeclaration' }>
  ) {
    const specs = item.type === 'ExportNamedDeclaration' ? item.specifiers : [];
    const types =
      item.exportKind === 'type' ||
      (specs.length > 0 && specs.every((s) => s.exportKind === 'type'));
    const link = item.source && { at: item, source: item.source.value, types };
    if (link) this.links.push(link);
    for (const s of specs) {
      if (link) this.reexports.set(key(s.exported)!, { link, imported: key(s.local)! });
      else this.exports.set(key(s.exported)!, key(s.local)!);
    }
  }
}

export type Sources = Map<string, Source>;

// Resolve only explicit local bindings and static named exports. Never evaluate project files.
export function resolveValue(
  files: Sources,
  src: Source,
  input: Value,
  depth = 0
): { src: Source; node: Value } {
  const node = src.value(input);
  if (depth > 12) return { src, node };
  const sym = src.symbol(node);
  if (sym?.link.target) {
    const other = files.get(sym.link.target);
    if (other) return resolveExport(files, other, sym.imported, depth + 1);
  }
  if (node?.type === 'MemberExpression') {
    const owner = resolveValue(files, src, node.object, depth + 1);
    const selected = prop(owner.node, key(node) ?? '');
    if (selected) return resolveValue(files, owner.src, selected, depth + 1);
  }
  return { src, node };
}

export function resolveExport(
  files: Sources,
  src: Source,
  name: string,
  depth = 0
): { src: Source; node: Value } {
  const out = src.reexports.get(name);
  const next = out?.link.target && files.get(out.link.target);
  if (out && next && depth < 12) return resolveExport(files, next, out.imported, depth + 1);
  const value =
    name === 'default' ? src.defaultValue : src.bindings.get(src.exports.get(name) ?? name);
  return resolveValue(files, src, value, depth + 1);
}
