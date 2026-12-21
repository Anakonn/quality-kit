import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
  writeSync,
  ftruncateSync
} from 'node:fs';
import { Problem, point, requireConfig } from './core.js';
import { local, read } from './paths.js';
import { add, type Task } from './project.js';

/** Never follow a replacement symlink, modify other hard links or overwrite a newer edit. */
function replace(root: string, file: string, before: string, after: string) {
  const handle = openSync(local(root, file), constants.O_RDWR | constants.O_NOFOLLOW);
  try {
    const info = fstatSync(handle);
    if (!info.isFile() || info.nlink !== 1 || readFileSync(handle, 'utf8') !== before) {
      throw new Problem('IO', 'Refusing to overwrite a changed or multiply linked file: ' + file);
    }
    const data = Buffer.from(after);
    let written = 0;
    while (written < data.length) {
      const n = writeSync(handle, data, written, data.length - written, written);
      if (!n) throw new Problem('IO', 'Cannot complete write: ' + file);
      written += n;
    }
    ftruncateSync(handle, data.length);
  } finally {
    closeSync(handle);
  }
}

export async function format(task: Task) {
  const { project, files, doctor, write } = task;
  const settings = project.config.format;
  requireConfig(settings, 'Enable format first.');
  const { ignore: _, ...options } = settings;
  const { format } = await import('oxfmt');
  if (doctor) return;
  async function apply(file: string, text: string) {
    const output = await format(file, text, options);
    if (output.errors.length || typeof output.code !== 'string') {
      throw new Problem(
        'ENGINE_FAILED',
        'Oxfmt could not format ' + file + '. Check the file syntax.'
      );
    }
    return output.code;
  }
  for (const file of files) {
    if (task.runtime.interrupted) break;
    const original = project.text(file);
    const code = await apply(file, original);
    if (code === original) continue;
    if (write) {
      try {
        replace(project.root, file, original, code);
      } finally {
        if (read(project.root, file) !== original) task.report.changedFiles.push(file);
      }
      const current = read(project.root, file);
      if (current === code && (await apply(file, current)) === current) continue;
    }
    add(
      task,
      'format/mismatch',
      'Run quality-kit format --write to apply the configured style.',
      point(file)
    );
  }
}
