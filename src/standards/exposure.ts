import { key, resolveValue, type Source, type Sources, type Value } from './syntax.js';

function derived(src: Source, callee: Value) {
  const sym = src.symbol(callee);
  return (
    !!sym &&
    /^(?:drizzle-orm\/|drizzle-)(?:typebox|zod|valibot|arktype)(?:\/|$)/.test(sym.link.source) &&
    /^create(?:Select|Update|Insert)Schema$/.test(sym.imported)
  );
}

// Follow a schema value, not unrelated imports or local variables with similar names.
export function exposes(
  files: Sources,
  owner: Source,
  value: Value,
  seen = new Set<Value>()
): boolean {
  const { src, node } = resolveValue(files, owner, value);
  if (!node || seen.has(node) || seen.size > 300) return false;
  seen.add(node);
  const check = (child: Value) => exposes(files, src, child, seen);
  if (node.type === 'ObjectExpression')
    return node.properties.some((p) => check(p.type === 'SpreadElement' ? p.argument : p.value));
  if (node.type === 'ArrayExpression') return node.elements.some(check);
  if (node.type === 'MemberExpression' && ['shape', 'properties'].includes(key(node) ?? ''))
    return check(node.object);
  if (node.type !== 'CallExpression') return false;
  if (derived(src, node.callee)) return true;
  const method = key(node.callee);
  if (method === 'Pick' || method === 'pick') return false;
  if (node.callee.type === 'MemberExpression' && check(node.callee.object)) return true;
  return node.arguments.some(check);
}
