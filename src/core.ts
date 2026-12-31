import { readFileSync } from 'node:fs';
import type { Check, EngineCheck, Failure, Location } from './index.js';

export const manifest: { version: string; dependencies: Record<string, string> } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
);
export const order: EngineCheck[] = [
  'format',
  'lint',
  'typecheck',
  'dead-code',
  'dupes',
  'complexity',
  'architecture',
  'rules'
];

export class Problem extends Error {
  constructor(
    public readonly code: Failure['code'],
    message: string
  ) {
    super(message);
  }
}

export function asFailure(check: Check | null, err: unknown): Failure {
  if (err instanceof Problem) return { check, code: err.code, message: err.message };
  if (err instanceof Error && 'code' in err && /^E[A-Z]+$/.test(String(err.code))) {
    return {
      check,
      code: 'IO',
      message: 'File operation failed (' + String(err.code) + '). Check permissions and paths.'
    };
  }
  return {
    check,
    code: 'INTERNAL',
    message: 'Unexpected failure. Check the installation and retry.'
  };
}

export function requireConfig(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Problem('CONFIG', message);
}
export function valid(
  condition: unknown,
  message = 'Invalid or incomplete engine output.'
): asserts condition {
  if (!condition) throw new Problem('INVALID_REPORT', message);
}
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function record(value: unknown): Record<string, unknown> {
  valid(isObject(value));
  return value;
}
export function array(value: unknown): unknown[] {
  valid(Array.isArray(value));
  return value;
}
export function integer(value: unknown, min = 0): number {
  valid(typeof value === 'number' && Number.isSafeInteger(value) && value >= min);
  return value;
}
export function string(value: unknown): string {
  valid(typeof value === 'string' && value.trim().length > 0);
  return value;
}
export function parseOutput(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Problem('INVALID_REPORT', 'Expected a complete JSON document from the engine.');
  }
}
export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
export function byPosition(a: Location, b: Location): number {
  return compare(a.path, b.path) || a.line - b.line || a.column - b.column;
}
export function point(path: string, line = 1, column = 1): Location {
  return { path, line: integer(line, 1), column: integer(column, 1) };
}
export function locationAt(path: string, text: string, offset: unknown): Location {
  const bytes = Buffer.from(text);
  const end = integer(offset);
  valid(end <= bytes.length && (end === bytes.length || (bytes[end] & 0xc0) !== 0x80));
  const before = bytes.toString('utf8', 0, end);
  return point(path, before.split('\n').length, before.length - before.lastIndexOf('\n'));
}
