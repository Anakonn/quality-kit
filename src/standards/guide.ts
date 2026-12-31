import { readFileSync } from 'node:fs';
import { Problem, manifest } from '../core.js';
import { catalog } from './catalog.js';
import type { describe } from './discovery.js';

const topics = {
  elysia: ['structure', 'controller', 'model', 'service'],
  drizzle: ['schema', 'datetime', 'indexes', 'transaction'],
  migration: ['overview', 'custom', 'release'],
  api: ['response', 'errors', 'pagination', 'nullable']
};
type Topic = keyof typeof topics;
function section(topic: Topic, part?: string) {
  const text = readFileSync(
    new URL('../../guides/' + topic + '.md', import.meta.url),
    'utf8'
  ).trim();
  if (!part) return text;
  const result = text.split(/(?=^## )/m).find((s) => s.startsWith('## ' + part + '\n'));
  if (!result) throw new Problem('IO', 'Missing guide section. Reinstall quality-kit.');
  return result.trim();
}
function topicName(name: string): name is Topic {
  return Object.hasOwn(topics, name);
}
function page(names: string[]) {
  const [name, part] = names;
  const rules = catalog();
  const rule = rules.find((r) => r.id === name?.toUpperCase());
  if (rule && !part)
    return {
      topic: rule.module,
      section: rule.topic,
      content: section(rule.module, rule.topic),
      rules: [rule]
    };
  if (!name)
    return {
      topic: null,
      section: null,
      content: 'Use quality-kit guide <technology> [topic] or quality-kit guide <rule-id>.',
      rules: []
    };
  if (name === 'drizzle' && part === 'migration') return page(['migration']);
  if (!topicName(name) || (part && !topics[name].includes(part)))
    throw new Problem('USAGE', 'Unknown guide. Use quality-kit guide for the topic list.');
  return {
    topic: name,
    section: part ?? null,
    content: section(name, part),
    rules: rules.filter((r) => r.module === name && (!part || r.topic === part))
  };
}

export function guide(names: string[], json: boolean, detected?: ReturnType<typeof describe>) {
  const result = { version: manifest.version, topics, detected, ...page(names) };
  if (json) {
    process.stdout.write(JSON.stringify(result) + '\n');
    return;
  }
  console.log('Quality Kit ' + manifest.version + '\n\n' + result.content);
  if (!names.length) {
    for (const [name, parts] of Object.entries(topics))
      console.log('  ' + name + '  ' + parts.join(', '));
    for (const [name, roots] of Object.entries(detected ?? {}))
      if (roots.length) console.log('Detected ' + name + '  ' + roots.join(', '));
  }
  for (const rule of result.rules)
    console.log(
      [
        '',
        rule.id + '  ' + rule.title + ' (' + rule.mode + ')',
        'Applies to  ' + rule.applies,
        rule.suggestion,
        'Good  ' + rule.good,
        'Avoid  ' + rule.bad,
        rule.guide
      ].join('\n')
    );
}
