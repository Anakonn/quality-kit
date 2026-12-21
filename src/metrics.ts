import { array, byPosition, integer, record, requireConfig, valid } from './core.js';
import { analyze, isolated, position } from './fallow.js';
import { reportPath } from './paths.js';
import { add, type Task } from './project.js';

export async function dupes(task: Task) {
  const cfg = task.project.config.duplication;
  requireConfig(cfg, 'Enable duplication first.');
  const { minLines, minTokens, threshold, severity } = cfg;
  task.result.details.push(
    'Mild mode. Minimum ' +
      minLines +
      ' lines and ' +
      minTokens +
      ' tokens. Maximum ' +
      threshold +
      '%.'
  );
  if (task.doctor) return;
  const root = isolated(task, 'dupes', task.files, {
    duplicates: { ignoreDefaults: false, skipLocal: false }
  });
  const { data, code } = await analyze(task, root, 'dupes', [
    '--mode',
    'mild',
    '--min-lines',
    String(minLines),
    '--min-tokens',
    String(minTokens),
    '--no-fragments',
    '--fail-on-issues'
  ]);
  const stats = record(data.stats);
  const groups = array(data.clone_groups);
  const count = integer(stats.clone_groups);
  const total = integer(stats.total_lines);
  const duplicated = integer(stats.duplicated_lines);
  valid(
    groups.length === count && data.clone_groups_omitted === 0 && data.clone_groups_shown === count
  );
  valid(
    duplicated <= total && duplicated > 0 === count > 0 && code === (count > 0 ? 1 : 0),
    'Clone statistics and exit code disagree.'
  );
  task.result.details.push(
    count + ' clone group(s). ' + duplicated + ' duplicated / ' + total + ' analyzed lines.'
  );
  const sources = new Set(task.files);
  for (const item of groups) {
    const group = record(item);
    const lines = integer(group.line_count, minLines),
      tokens = integer(group.token_count, minTokens);
    const locations = array(group.instances)
      .map((raw) => {
        const instance = record(raw);
        const path = reportPath(root, instance.file);
        valid(sources.has(path));
        return position(task, path, instance.start_line, instance.start_col);
      })
      .sort(byPosition);
    valid(locations.length >= 2);
    // Fallow's native threshold of zero disables its gate. Use raw counts instead.
    if (!threshold || duplicated * 100 > total * threshold) {
      add(
        task,
        'duplication/clone',
        'Repeated block of ' + lines + ' lines (' + tokens + ' tokens).',
        locations[0],
        severity,
        locations.slice(1)
      );
    }
  }
}

export async function complexity(task: Task) {
  const cfg = task.project.config.complexity;
  requireConfig(cfg, 'Enable complexity first.');
  task.result.details.push(
    'Cyclomatic limit: ' + cfg.cyclomatic + '. Cognitive limit: ' + cfg.cognitive + '.'
  );
  if (task.doctor) return;
  const root = isolated(task, 'complexity', task.files, {});
  const { data, code } = await analyze(task, root, 'health', [
    '--complexity',
    '--max-cyclomatic',
    String(cfg.cyclomatic),
    '--max-cognitive',
    String(cfg.cognitive)
  ]);
  const summary = record(data.summary);
  const findings = array(data.findings);
  valid(
    integer(summary.functions_above_threshold) === findings.length &&
      (code === 0 || findings.length > 0)
  );
  valid(
    summary.max_cyclomatic_threshold === cfg.cyclomatic &&
      summary.max_cognitive_threshold === cfg.cognitive
  );
  valid(
    integer(summary.files_analyzed) === task.files.length,
    'Fallow could not measure every selected file.'
  );
  const sources = new Set(task.files);
  for (const raw of findings) {
    const fn = record(raw);
    const file = reportPath(root, fn.path);
    valid(sources.has(file));
    const location = position(task, file, fn.line, fn.col);
    for (const metric of ['cyclomatic', 'cognitive'] as const) {
      const score = integer(fn[metric]);
      if (score > cfg[metric])
        add(
          task,
          'complexity/' + metric,
          metric + ' complexity ' + score + ' exceeds ' + cfg[metric] + '.',
          location,
          cfg.severity
        );
    }
  }
}
