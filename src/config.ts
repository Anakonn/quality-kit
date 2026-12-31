import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import type { Expression, Statement } from 'oxc-parser';
import type { Preset, QualityConfig } from './index.js';
import { Problem, requireConfig } from './core.js';
import { clean, defaultGlob, matcher, read } from './paths.js';

const configNames = ['quality.config.ts', 'quality.config.json'];
const syntax =
  'Use a named defineConfig import from quality-kit and export default defineConfig({...}).';
const literalError = 'Use only static objects, arrays, booleans, finite numbers and strings.';
const existing = (root: string) =>
  configNames.filter((n) => lstatSync(join(root, n), { throwIfNoEntry: false }));

function literal(node: Expression): unknown {
  if (node.type === 'Literal') {
    const value = node.value;
    requireConfig(
      typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value),
      literalError
    );
    return value;
  }
  if (node.type === 'ArrayExpression')
    return node.elements.map((item) => {
      requireConfig(item && item.type !== 'SpreadElement', literalError);
      return literal(item);
    });
  requireConfig(node.type === 'ObjectExpression', literalError);
  const result: Record<string, unknown> = {};
  for (const prop of node.properties) {
    requireConfig(
      prop.type === 'Property' &&
        !prop.computed &&
        !prop.shorthand &&
        !prop.method &&
        prop.kind === 'init',
      literalError
    );
    const key =
      prop.key.type === 'Identifier'
        ? prop.key.name
        : prop.key.type === 'Literal'
          ? prop.key.value
          : undefined;
    requireConfig(typeof key === 'string', literalError);
    requireConfig(!Object.hasOwn(Object.prototype, key), 'Invalid config key.');
    requireConfig(!Object.hasOwn(result, key), 'Duplicate configuration key.');
    result[key] = literal(prop.value as Expression);
  }
  return result;
}

async function parseConfig(file: string, text: string): Promise<unknown> {
  const json = file.endsWith('.json');
  requireConfig(json || file.endsWith('.ts'), 'Configuration must have a .ts or .json extension.');
  if (json) {
    try {
      JSON.parse(text);
    } catch {
      throw new Problem('CONFIG', 'Invalid JSON configuration.');
    }
  }
  const { parseSync } = await import('oxc-parser');
  // Use the same ordered property visitor for JSON to reject repeated keys.
  const { program, errors } = parseSync(
    'quality.config.ts',
    json ? 'export default ' + text : text,
    { sourceType: 'module' }
  );
  const body = program.body;
  requireConfig(errors.length === 0 && !program.hashbang && body.length === (json ? 1 : 2), syntax);
  const last = body.at(-1);
  requireConfig(last?.type === 'ExportDefaultDeclaration', syntax);
  const expr = last.declaration;
  if (json) {
    requireConfig(expr.type === 'ObjectExpression', 'Expected a JSON object.');
    return literal(expr);
  }
  checkImport(body[0]);
  return parseDeclaration(expr);
}

function checkImport(statement: Statement) {
  requireConfig(
    statement.type === 'ImportDeclaration' &&
      statement.source.value === 'quality-kit' &&
      statement.importKind === 'value' &&
      !statement.attributes.length &&
      statement.specifiers.length === 1,
    syntax
  );
  const spec = statement.specifiers[0];
  requireConfig(
    spec.type === 'ImportSpecifier' &&
      spec.importKind === 'value' &&
      spec.imported.type === 'Identifier' &&
      spec.imported.name === 'defineConfig' &&
      spec.local.name === 'defineConfig',
    syntax
  );
}

function parseDeclaration(expr: Expression | Statement) {
  requireConfig(
    expr.type === 'CallExpression' &&
      !expr.optional &&
      !expr.typeArguments &&
      expr.callee.type === 'Identifier' &&
      expr.callee.name === 'defineConfig' &&
      expr.arguments.length === 1,
    syntax
  );
  const arg = expr.arguments[0];
  requireConfig(arg.type === 'ObjectExpression', syntax);
  return literal(arg);
}

const schema = JSON.parse(
  readFileSync(new URL('../schemas/config-v1.schema.json', import.meta.url), 'utf8')
);
const validate = new Ajv2020({ ownProperties: true }).compile<QualityConfig>(schema);
function verify(config: unknown): asserts config is QualityConfig {
  if (!validate(config)) {
    const issue = validate.errors?.[0];
    const path = issue?.instancePath || 'configuration';
    throw new Problem(
      'CONFIG',
      path + ' ' + issue?.message + '. Check schemaVersion, fields and incompatible options.'
    );
  }
  verifySettings(config);
}

function verifySettings(config: QualityConfig) {
  const exceptions = (config.deadCode && config.deadCode.devDependencyAllowlist) || [];
  requireConfig(
    new Set(exceptions.map((e) => e.package)).size === exceptions.length,
    'Duplicate devDependencyAllowlist package.'
  );
  for (const patterns of [
    config.include,
    config.ignore,
    config.entry,
    config.supportEntry,
    config.format && config.format.ignore,
    config.lint && config.lint.ignore,
    config.duplication && config.duplication.include
  ])
    if (patterns) matcher(patterns);
  verifyModules(config.modules);
  for (const path of config.rules ?? []) clean(path);
  if (config.typecheck && config.typecheck.project) clean(config.typecheck.project);
}

function verifyModules(modules: QualityConfig['modules']) {
  for (const tech of [modules?.elysia, modules?.drizzle])
    for (const root of tech?.roots ?? []) if (root !== '.') clean(root);
  if (modules?.drizzle?.schema) clean(modules.drizzle.schema);
  if (modules?.drizzle?.migrations) clean(modules.drizzle.migrations);
}

function resolveConfig(user: QualityConfig) {
  const preset = user.preset ?? 'base';
  const opt = user.format;
  return {
    preset,
    include: user.include ?? [defaultGlob],
    ignore: user.ignore ?? [],
    entry: user.entry,
    supportEntry: user.supportEntry,
    format:
      opt === false
        ? (false as const)
        : {
            useTabs: false,
            tabWidth: 2,
            singleQuote: true,
            trailingComma: 'none' as const,
            printWidth: 100,
            ignore: [] as string[],
            ...opt
          },
    lint:
      user.lint === false
        ? (false as const)
        : { typeAware: false, ignore: [] as string[], ...user.lint },
    typecheck:
      user.typecheck === false ? (false as const) : { project: 'tsconfig.json', ...user.typecheck },
    deadCode:
      user.deadCode === false ? (false as const) : { devDependencyAllowlist: [], ...user.deadCode },
    duplication:
      user.duplication === false
        ? (false as const)
        : {
            include: user.include ?? [defaultGlob],
            minLines: 8,
            minTokens: 80,
            threshold: 0,
            severity: 'error' as const,
            ...user.duplication
          },
    complexity:
      user.complexity === false
        ? (false as const)
        : { cyclomatic: 15, cognitive: 20, severity: 'warn' as const, ...user.complexity },
    architecture:
      user.architecture === false
        ? (false as const)
        : { cycles: 'warn' as const, ...user.architecture },
    modules: user.modules ?? {},
    rules: user.rules ?? []
  };
}
export type Config = ReturnType<typeof resolveConfig>;

export async function loadConfig(root: string, path?: string) {
  const found = existing(root);
  requireConfig(
    path || found.length < 2,
    'Multiple configuration files found. Select one with --config.'
  );
  const file = path ? clean(path) : (found[0] ?? null);
  const value = file ? await parseConfig(file, read(root, file)) : { schemaVersion: 1 };
  verify(value);
  return { file, options: resolveConfig(value) };
}

export function initialize(root: string, preset: Preset, write: boolean): string {
  const found = existing(root);
  const text =
    "import { defineConfig } from 'quality-kit';\n\nexport default defineConfig({\n  schemaVersion: 1,\n  preset: '" +
    preset +
    "'\n});\n";
  if (!write) return (found.length ? 'Existing: ' + found.join(', ') + '\n\n' : '') + text;
  requireConfig(!found.length, 'A configuration already exists. Nothing was written.');
  writeFileSync(join(root, configNames[0]), text, { flag: 'wx' });
  return 'Created ' + configNames[0] + '\n';
}
