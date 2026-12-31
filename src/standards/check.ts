import type { Location, ModuleName, Report } from '../index.js';
import { manifest, asFailure } from '../core.js';
import { definition, type RuleId } from './catalog.js';

export type Emit = (id: RuleId, location: Location, message?: string, related?: Location[]) => void;

export function inspect(
  report: Report,
  name: ModuleName,
  files: number,
  details: string[],
  analyze: (emit: Emit) => void
) {
  const result = { name, files, details, engine: 'quality-kit', engineVersion: manifest.version };
  let failed = false;
  try {
    if (report.command !== 'doctor')
      analyze((id, location, message, related = []) => {
        failed = true;
        const { title, suggestion, guide } = definition(id);
        report.diagnostics.push({
          check: name,
          ruleId: id,
          severity: 'error',
          message: message ?? title,
          location,
          suggestion,
          guide,
          related
        });
      });
    report.checks.push({ ...result, status: failed ? 'failed' : 'passed' });
  } catch (error) {
    report.checks.push({ ...result, status: 'error' });
    report.failures.push(asFailure(name, error));
  }
}
