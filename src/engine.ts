import { spawn, type ChildProcess } from 'node:child_process';
import { constants, accessSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { EngineCheck } from './index.js';
import { Problem, manifest } from './core.js';

const engineNames = {
  format: 'oxfmt',
  lint: 'oxlint',
  typecheck: 'typescript',
  'dead-code': 'fallow',
  dupes: 'fallow',
  complexity: 'fallow',
  architecture: 'fallow',
  rules: '@ast-grep/cli'
} as const;
export function engineFor(name: EngineCheck) {
  return engineNames[name];
}
type EngineName = (typeof engineNames)[EngineCheck] | 'oxlint-tsgolint';
const commands = {
  '@ast-grep/cli': 'ast-grep',
  typescript: 'tsc',
  oxfmt: 'oxfmt',
  oxlint: 'oxlint',
  fallow: 'fallow',
  'oxlint-tsgolint': 'tsgolint'
};

export interface Engine {
  name: EngineName;
  executable: string;
  version: string;
}
export interface Output {
  stdout: string;
  stderr: string;
  code: number;
}

function packageFile(name: EngineName, root: string): string {
  if (name === 'typescript') return join(root, 'node_modules/typescript/package.json');
  const require = createRequire(import.meta.url);
  switch (name) {
    case 'oxfmt':
      return require.resolve('oxfmt/package.json');
    case 'oxlint':
      return require.resolve('oxlint/package.json');
    case 'oxlint-tsgolint':
      return require.resolve('oxlint-tsgolint/package.json');
    case 'fallow':
      return require.resolve('fallow/package.json');
    case '@ast-grep/cli':
      return require.resolve('@ast-grep/cli/package.json');
  }
}

function resolveEngine(name: EngineName, root: string): Engine {
  try {
    const path = packageFile(name, root);
    const data = JSON.parse(readFileSync(path, 'utf8'));
    if (
      data.name !== name ||
      typeof data.version !== 'string' ||
      (name === 'typescript'
        ? !/^7\.\d+\.\d+$/.test(data.version)
        : data.version !== manifest.dependencies[name])
    ) {
      throw new Problem(
        'ENGINE_VERSION',
        name === 'typescript'
          ? 'Install TypeScript 7 in this project.'
          : 'Reinstall the pinned version of ' + name + '.'
      );
    }
    const executable = join(dirname(path), data.bin[commands[name]]);
    accessSync(executable, constants.X_OK);
    if (name === 'oxlint-tsgolint') {
      const native = createRequire(path).resolve(
        '@oxlint-tsgolint/' + process.platform + '-' + process.arch + '/tsgolint'
      );
      accessSync(native, constants.X_OK);
      return { name, version: data.version, executable: native };
    }
    return { name, version: data.version, executable };
  } catch (err) {
    if (err instanceof Problem) throw err;
    throw new Problem(
      'MISSING_ENGINE',
      name === 'typescript'
        ? 'Install TypeScript 7 in this project.'
        : 'Install ' + name + ' and its platform dependencies with Quality Kit.'
    );
  }
}

export class Runtime {
  readonly temp = mkdtempSync(join(tmpdir(), 'quality-kit-'));
  private readonly tools = new Map<EngineName, Promise<Engine>>();
  private active?: ChildProcess;
  interrupted = false;

  constructor(readonly root: string) {}

  stop = () => {
    this.interrupted = true;
    this.terminate();
  };
  private terminate() {
    const pid = this.active?.pid;
    if (pid) {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        this.active?.kill('SIGKILL');
      }
    }
  }
  clean() {
    rmSync(this.temp, { recursive: true, force: true });
  }

  engine(name: EngineName): Promise<Engine> {
    let task = this.tools.get(name);
    if (!task) {
      task = this.probe(name);
      this.tools.set(name, task);
    }
    return task;
  }

  private async probe(name: EngineName) {
    const engine = resolveEngine(name, this.root);
    if (name === 'oxlint-tsgolint') return engine;
    const { stdout, stderr, code } = await this.run(engine, ['--version'], this.temp);
    if (code !== 0)
      throw new Problem(
        'MISSING_ENGINE',
        'Cannot start ' + name + '. Check platform dependencies.'
      );
    const reported = (stdout + '\n' + stderr).match(
      /^(?:[A-Za-z-]+:?\s+)?(\d+\.\d+\.\d+)\s*$/m
    )?.[1];
    if (reported !== engine.version)
      throw new Problem('ENGINE_VERSION', name + ' binary and package version do not match.');
    return engine;
  }

  async run(engine: Engine, args: string[], cwd = this.root, backend?: Engine): Promise<Output> {
    if (this.interrupted) throw new Problem('ENGINE_FAILED', 'Interrupted.');
    const temp = this.temp;
    const env: NodeJS.ProcessEnv = {
      HOME: temp,
      TMPDIR: temp,
      XDG_CACHE_HOME: temp,
      XDG_CONFIG_HOME: temp,
      PATH: [...(backend ? [dirname(backend.executable)] : []), dirname(process.execPath)].join(
        ':'
      ),
      LANG: 'C.UTF-8',
      CI: '1',
      NO_COLOR: '1',
      DO_NOT_TRACK: '1',
      FALLOW_NO_UPDATE_CHECK: '1',
      RAYON_NUM_THREADS: '4',
      GOMAXPROCS: '4',
      // The selected backend must win over any package manager shim in the target.
      ...(backend ? { OXLINT_TSGOLINT_PATH: backend.executable } : {})
    };
    return new Promise((resolve, reject) => {
      const child = spawn(engine.executable, args, {
        cwd,
        env,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      this.active = child;
      const limit = setTimeout(() => this.terminate(), 5 * 60_000);
      limit.unref();
      const out: Buffer[] = [],
        err: Buffer[] = [];
      let size = 0;
      const collect = (buffers: Buffer[]) => (chunk: Buffer) => {
        size += chunk.length;
        if (size > 96 * 1024 * 1024) this.terminate();
        else buffers.push(chunk);
      };
      child.stdout.on('data', collect(out));
      child.stderr.on('data', collect(err));
      child.once('error', () =>
        reject(new Problem('MISSING_ENGINE', 'Cannot execute ' + engine.name + '.'))
      );
      child.once('close', (code, signal) => {
        clearTimeout(limit);
        this.active = undefined;
        if (code === null || signal || size > 96 * 1024 * 1024) {
          reject(
            new Problem(
              'ENGINE_FAILED',
              engine.name +
                ' stopped unexpectedly or exceeded the five-minute or 96 MiB output limit.'
            )
          );
        } else
          resolve({
            code,
            stdout: Buffer.concat(out).toString(),
            stderr: Buffer.concat(err).toString()
          });
      });
    });
  }
}
