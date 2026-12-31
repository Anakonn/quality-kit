import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { EngineCheck, CheckResult, Diagnostic, Location, Report, Severity } from './index.js';
import type { Config } from './config.js';
import type { Engine, Runtime } from './engine.js';
import { Problem, isObject } from './core.js';
import { matcher, packageData, scan, read, clean } from './paths.js';

const aliases = { 'dead-code': 'deadCode', dupes: 'duplication' } as const;
export function field(name: EngineCheck): keyof Config {
  if (name === 'dead-code' || name === 'dupes') return aliases[name];
  return name;
}

function values(data: unknown): string[] {
  if (typeof data === 'string') return [data];
  if (Array.isArray(data)) return data.flatMap(values);
  return isObject(data) ? Object.values(data).flatMap(values) : [];
}

function inferred(cfg: Config, root: string, files: string[]): string[] {
  if (cfg.preset === 'cloudflare-worker') return ['src/index.ts'];
  if (cfg.preset === 'library') {
    const pkg = packageData(root);
    const mapped = [...new Set([pkg.exports, pkg.main, pkg.bin].flatMap(values))];
    return mapped.map(clean).filter((path) => files.some(matcher([path])));
  }
  return ['src/index.ts', 'src/index.js', 'index.ts', 'index.js'].filter((name) =>
    files.includes(name)
  );
}

function expand(patterns: string[], files: string[], optional: boolean, notes: string[]) {
  const selected = new Set<string>();
  for (const pattern of patterns) {
    const hits = files.filter(matcher([pattern]));
    if (!hits.length) {
      if (optional && /[*?{[]/.test(pattern))
        notes.push('No support files matched ' + pattern + '.');
      else throw new Problem('NO_INPUT', 'No entry matched ' + pattern + '.');
    }
    for (const path of hits) selected.add(path);
  }
  return [...selected].sort();
}

export class Project {
  readonly sources: string[];
  readonly metadata: string[] = [];
  readonly targets: string[];
  private readonly texts = new Map<string, string>();

  constructor(
    readonly root: string,
    readonly config: Config,
    readonly file: string | null
  ) {
    this.sources = scan(root, '', false, this.metadata);
    const include = matcher(config.include),
      ignore = matcher(config.ignore);
    this.targets = this.sources.filter((path) => include(path) && !ignore(path));
  }

  files(name: EngineCheck): string[] {
    const opt = this.config;
    if (name === 'dupes' && opt.duplication)
      return this.targets.filter(matcher(opt.duplication.include));
    if (name === 'format' || name === 'lint') {
      const config = opt[name];
      if (config) {
        const ignore = matcher(config.ignore);
        return this.targets.filter((f) => !ignore(f));
      }
    }
    return this.targets;
  }

  text(file: string): string {
    const cached = this.texts.get(file);
    if (cached !== undefined) return cached;
    const text = read(this.root, file);
    this.texts.set(file, text);
    return text;
  }

  entries() {
    const cfg = this.config;
    const notes: string[] = [];
    const runtime = expand(
      cfg.entry ?? inferred(cfg, this.root, this.sources),
      this.sources,
      false,
      notes
    );
    if (!runtime.length)
      throw new Problem(
        'NO_INPUT',
        'No source entry detected. Set entry to the original source paths.'
      );
    const defaults = ['**/*.{test,spec}.{ts,tsx,js,mjs,cjs}', 'scripts/**/*.{ts,js,mjs,cjs}'];
    if (cfg.preset === 'cloudflare-worker')
      defaults.push(...['src/local.ts', 'build.ts'].filter((p) => this.sources.includes(p)));
    const support = expand(cfg.supportEntry ?? defaults, this.sources, true, notes).filter(
      (path) => {
        if (!runtime.includes(path)) return true;
        notes.push('Runtime entry takes precedence: ' + path);
        return false;
      }
    );
    return { runtime, support, notes };
  }

  describe() {
    const legacy = [
      '.oxlintrc.json',
      'oxlint.config.ts',
      'oxlint.config.js',
      '.oxfmtrc.json',
      '.oxfmtrc.jsonc',
      'oxfmt.config.ts',
      'oxfmt.config.js',
      '.fallowrc.json',
      'fallow.toml',
      '.fallowrc.toml',
      'sgconfig.yml',
      'sgconfig.yaml',
      '.prettierrc',
      '.prettierrc.json',
      'prettier.config.js',
      'eslint.config.js',
      'eslint.config.mjs',
      'eslint.config.ts',
      '.jscpd.json',
      'knip.json',
      'knip.ts',
      'knip.jsonc',
      '.eslintignore',
      '.editorconfig'
    ];
    const existing = legacy.filter((file) => existsSync(join(this.root, file)));
    return [
      'Configuration: ' + (this.file ?? 'built-in defaults') + '.',
      'Preset: ' + this.config.preset + '.',
      ...(existing.length ? ['Existing settings (not merged): ' + existing.join(', ') + '.'] : [])
    ];
  }

  snapshot(runtime: Runtime, label: string, files: string[]) {
    const root = join(runtime.temp, label);
    mkdirSync(root, { recursive: true });
    for (const file of files) {
      const dest = join(root, file);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, this.text(file));
    }
    return root;
  }
}

export interface Task {
  project: Project;
  runtime: Runtime;
  engine: Engine;
  result: CheckResult;
  report: Report;
  files: string[];
  doctor: boolean;
  write: boolean;
}

export function add(
  task: Task,
  ruleId: string,
  message: string,
  location: Location | null,
  severity: Severity = 'error',
  related: Location[] = []
) {
  const diagnostic: Diagnostic = {
    check: task.result.name,
    ruleId,
    message,
    severity,
    location,
    related
  };
  task.report.diagnostics.push(diagnostic);
}

export function ensureInput(
  size: number,
  message = 'No files selected. Check include and ignore patterns.'
) {
  if (size === 0) throw new Problem('NO_INPUT', message);
}
