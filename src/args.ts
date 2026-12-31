import { Problem, manifest } from './core.js';
import type { Command, Preset } from './index.js';

export interface Options {
  command: Command | 'init' | 'guide';
  topics: string[];
  release: boolean;
  base?: string;
  root?: string;
  config?: string;
  json: boolean;
  maxWarnings: number | null;
  write: boolean;
  preset: Preset;
}

const commands: Record<Options['command'], string> = {
  guide: 'Read offline guides for elysia, drizzle, migration, api or a rule ID.',
  init: 'Preview a config or create quality.config.ts with --write.',
  doctor: 'Check settings, files, entries and installed tools.',
  check: 'Run every enabled check.',
  format: 'Check formatting or explicitly write formatted files.',
  lint: 'Check correctness and optional type-aware lint rules.',
  typecheck: 'Run the local TypeScript 7 compiler without emitting files.',
  'dead-code': 'Find unused code and dependency mistakes.',
  dupes: 'Find repeated code blocks.',
  complexity: 'Check cognitive and cyclomatic function complexity.',
  architecture: 'Find circular imports.',
  rules: 'Scan for violations of local ast-grep rules.'
};
function isCommand(name: string): name is Options['command'] {
  return Object.hasOwn(commands, name);
}
export function requested(args: string[]): Command | null {
  const name = args[0];
  return isCommand(name) && name !== 'init' && name !== 'guide' ? name : null;
}
function flags(command: Options['command']): string[] {
  if (command === 'init') return ['--root', '--preset', '--write'];
  const options = ['--root', '--config', '--json'];
  if (command === 'guide') return options;
  if (command === 'check') options.push('--release', '--base');
  if (command !== 'doctor') options.push('--max-warnings');
  if (command === 'format') options.push('--write', '--check');
  return options;
}
const argumentsByFlag: Record<string, string> = {
  '--base': 'ref',
  '--root': 'dir',
  '--config': 'file',
  '--max-warnings': 'n',
  '--preset': 'name'
};
function help(command?: Options['command']) {
  if (command) {
    const options = flags(command).map(
      (f) => '[' + f + (argumentsByFlag[f] ? ' <' + argumentsByFlag[f] + '>' : '') + ']'
    );
    return (
      'quality-kit ' +
      command +
      (command === 'guide' ? ' [technology [topic] | rule-id]' : '') +
      ' ' +
      options.join(' ') +
      '\n' +
      commands[command] +
      (command === 'init' ? '\nPresets: base, library, cloudflare-worker.' : '') +
      '\n'
    );
  }
  return [
    'Quality Kit ' + manifest.version,
    'Usage: quality-kit <command> [options]',
    '',
    ...Object.entries(commands).map(([name, description]) => '  ' + name.padEnd(16) + description),
    '',
    'Use quality-kit <command> --help for options. Use --version to show the CLI version.',
    'Exit codes: 0 pass, 1 quality violation, 2 execution error, 130 interruption.',
    ''
  ].join('\n');
}
function usage(reason: string): never {
  throw new Problem('USAGE', reason + ' See quality-kit --help.');
}
export function parse(args: string[]): Options | string {
  if (!args.length || (args.length === 1 && args[0] === '--help')) return help();
  if (args.length === 1 && args[0] === '--version') return manifest.version + '\n';
  const [command, ...rest] = args;
  if (!isCommand(command)) usage('Expected one supported command.');
  if (rest.length === 1 && rest[0] === '--help') return help(command);
  const options: Options = {
    command,
    topics: [],
    release:
      command === 'check' &&
      process.env.GITHUB_ACTIONS === 'true' &&
      process.env.GITHUB_BASE_REF === 'prod',
    write: false,
    preset: 'base',
    maxWarnings: null,
    json: false
  };
  readFlags(options, rest);
  if (options.base && !options.release) usage('--base requires --release.');
  return options;
}

function setValue(options: Options, name: string, value: string) {
  if (name === '--base') options.base = value;
  else if (name === '--root') options.root = value;
  else if (name === '--config') options.config = value;
  else if (name === '--max-warnings') {
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
      usage('Expected a nonnegative integer for --max-warnings.');
    options.maxWarnings = Number(value);
  } else {
    if (value !== 'base' && value !== 'library' && value !== 'cloudflare-worker')
      usage('Unknown preset.');
    options.preset = value;
  }
}
function topicArgument(options: Options, name: string) {
  return options.command === 'guide' && !name.startsWith('-') && options.topics.length < 2;
}
function readFlags(options: Options, rest: string[]) {
  const { command } = options;
  const seen = new Set<string>();
  for (let index = 0; index < rest.length; index++) {
    const name = rest[index];
    if (topicArgument(options, name)) {
      options.topics.push(name);
      continue;
    }
    if (!flags(command).includes(name)) usage('Unsupported argument for ' + command + '.');
    if (seen.has(name)) usage('Duplicate option ' + name + '.');
    seen.add(name);
    if (name === '--release') options.release = true;
    else if (name === '--write') options.write = true;
    else if (name === '--json') options.json = true;
    else if (name !== '--check') {
      const value = rest[++index];
      if (!value || value.startsWith('--') || /\p{Cc}/u.test(value))
        usage('Missing value for ' + name + '.');
      setValue(options, name, value);
    }
  }
  if (seen.has('--check') && options.write) usage('Choose either --check or --write.');
}
