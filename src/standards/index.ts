import type { Options } from '../args.js';
import type { Project } from '../project.js';
import type { Report } from '../index.js';
import { discover, describe, type Discovery } from './discovery.js';
import { inspect } from './check.js';

async function checkHistory(project: Project, options: Options, report: Report, d: Discovery) {
  if (!options.release && !d.migrations.length) return;
  let error: unknown;
  let base: import('./release.js').Baseline | undefined;
  if (options.release) {
    const { releaseBase } = await import('./release.js');
    try {
      base = releaseBase(project, options.base, d);
    } catch (err) {
      error = err;
    }
  }
  if (!d.migrations.length && !error) return;
  const { migrations } = await import('./migration.js');
  const files = project.metadata.filter((f) =>
    d.migrations.some((m) => f.startsWith(m + '/'))
  ).length;
  const details = [...d.migrations, ...(base ? ['Release base: ' + base.sha] : [])];
  inspect(report, 'migration', files, details, (emit) => {
    migrations(project, d.migrations, base, emit);
    // A missing baseline cannot turn a release into a successful normal check.
    if (error) throw error;
  });
}

export async function standards(project: Project, options: Options, report: Report) {
  const d = discover(project);
  const paths = describe(d);
  const apps = d.scopes.filter((s) => s.elysia);
  const databases = d.scopes.filter((s) => s.postgres || s.orm);
  const count = (parts: typeof apps) => parts.reduce((n, s) => n + s.sources.size, 0);
  if (apps.length) {
    const { elysia } = await import('./elysia.js');
    inspect(report, 'elysia', count(apps), paths.elysia, (emit) => elysia(apps, d.files, emit));
  }
  if (databases.length) {
    const { drizzle } = await import('./drizzle.js');
    inspect(report, 'drizzle', count(databases), paths.drizzle, (emit) =>
      drizzle(databases, d.files, emit)
    );
  }
  await checkHistory(project, options, report, d);
}
