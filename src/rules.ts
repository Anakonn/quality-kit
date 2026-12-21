import { statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseAllDocuments } from 'yaml';
import {
  Problem,
  array,
  isObject,
  locationAt,
  parseOutput,
  record,
  requireConfig,
  string,
  valid
} from './core.js';
import { clean, local, read, reportPath, scan } from './paths.js';
import { add, type Task } from './project.js';

interface Rule {
  id: string;
  language: string;
  message: string;
  severity: 'warning' | 'error';
  rule: Record<string, unknown>;
}
function validate(raw: unknown, file: string): asserts raw is Rule {
  const keys = ['id', 'language', 'message', 'severity', 'rule'];
  requireConfig(
    isObject(raw) &&
      Object.keys(raw).every((name) => keys.includes(name)) &&
      typeof raw.id === 'string' &&
      /^[a-zA-Z0-9][\w./-]*$/.test(raw.id) &&
      typeof raw.message === 'string' &&
      raw.message.trim() &&
      (raw.severity === 'warning' || raw.severity === 'error') &&
      typeof raw.language === 'string' &&
      ['TypeScript', 'Tsx', 'JavaScript'].includes(raw.language) &&
      isObject(raw.rule) &&
      Object.keys(raw.rule).length,
    'Invalid or unsupported rule in ' + file + '.'
  );
}

function loadRules(task: Task) {
  const { root, config } = task.project;
  const rules = new Map<string, Rule>();
  for (const path of config.rules) {
    const name = clean(path);
    const dir = statSync(local(root, name, 'either')).isDirectory();
    const files = dir ? scan(root, name, true) : [name];
    requireConfig(files.length, 'Rule directory contains no YAML files: ' + name);
    for (const file of files) {
      requireConfig(/\.ya?ml$/i.test(file), 'Expected a YAML file: ' + file);
      const docs = parseAllDocuments(read(root, file), { prettyErrors: false, uniqueKeys: true });
      requireConfig(docs.length, 'Empty YAML file: ' + file);
      for (const doc of docs) {
        requireConfig(!doc.errors.length && !doc.warnings.length, 'Invalid YAML: ' + file);
        let value: unknown;
        try {
          value = doc.toJS({ maxAliasCount: 0 });
        } catch {
          throw new Problem('CONFIG', 'Unsupported YAML values in ' + file + '.');
        }
        validate(value, file);
        requireConfig(!rules.has(value.id), 'Duplicate rule ID in ' + file + '.');
        rules.set(value.id, value);
      }
    }
  }
  return rules;
}

export async function rules(task: Task) {
  const items = loadRules(task);
  task.result.details.push('Local rules: ' + items.size + '.');
  const root = task.project.snapshot(task.runtime, 'patterns', task.doctor ? [] : task.files);
  const definitions = join(task.runtime.temp, 'definitions');
  mkdirSync(definitions);
  const selected = new Set(task.files);
  let index = 0;
  for (const def of items.values()) {
    // Pass a single, normalized data document. Do not read project sgconfig or interpolate captures into reports.
    const ruleFile = join(definitions, String(index++) + '.yaml');
    writeFileSync(ruleFile, JSON.stringify(def));
    const output = await task.runtime.run(
      task.engine,
      [
        'scan',
        '--rule',
        ruleFile,
        '--json=compact',
        '--no-ignore',
        'hidden',
        '--no-ignore',
        'parent',
        '--',
        '.'
      ],
      root
    );
    if (output.code > 1 || !output.stdout.trim())
      throw new Problem('CONFIG', 'ast-grep could not load rule ' + def.id + '.');
    const matches = array(parseOutput(output.stdout));
    valid(
      output.code === (matches.length && def.severity === 'error' ? 1 : 0),
      'ast-grep status disagrees with its findings.'
    );
    for (const row of matches) {
      const hit = record(row);
      const path = reportPath(root, hit.file);
      valid(selected.has(path) && string(hit.ruleId) === def.id && hit.severity === def.severity);
      const where = locationAt(
        path,
        task.project.text(path),
        record(record(hit.range).byteOffset).start
      );
      add(
        task,
        'rules/' + def.id,
        def.message.trim().replace(/\p{Cc}/gu, ' '),
        where,
        def.severity === 'error' ? 'error' : 'warn'
      );
    }
  }
}
