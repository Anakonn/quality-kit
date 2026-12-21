/** All paths, including globs, are relative to the project root. */
export type Preset = 'base' | 'library' | 'cloudflare-worker';
export type Severity = 'error' | 'warn';
export type Exception = { package: string; reason: string };

export interface QualityConfig {
  $schema?: string;
  schemaVersion: 1;
  preset?: Preset;
  include?: string[];
  ignore?: string[];
  entry?: string[];
  supportEntry?: string[];
  format?:
    | false
    | {
        useTabs?: boolean;
        tabWidth?: number;
        singleQuote?: boolean;
        trailingComma?: 'none' | 'es5' | 'all';
        printWidth?: number;
        ignore?: string[];
      };
  lint?: false | { typeAware?: boolean; ignore?: string[] };
  typecheck?: false | { project?: string };
  deadCode?: false | { devDependencyAllowlist?: Exception[] };
  duplication?:
    | false
    | {
        include?: string[];
        minLines?: number;
        minTokens?: number;
        threshold?: number;
        severity?: Severity;
      };
  complexity?: false | { cyclomatic?: number; cognitive?: number; severity?: Severity };
  architecture?: false | { cycles?: Severity };
  rules?: string[];
}

/** Provides editor types. The CLI parses config files statically and never calls this function. */
export function defineConfig(config: QualityConfig): QualityConfig {
  return config;
}

export type Check =
  | 'format'
  | 'lint'
  | 'typecheck'
  | 'dead-code'
  | 'dupes'
  | 'complexity'
  | 'architecture'
  | 'rules';
export type Command = Check | 'doctor' | 'check';
export type Location = { path: string; line: number; column: number };
export type Diagnostic = {
  check: Check;
  ruleId: string;
  severity: Severity;
  message: string;
  location: Location | null;
  related: Location[];
};
export type Failure = {
  check: Check | null;
  code:
    | 'USAGE'
    | 'CONFIG'
    | 'NO_INPUT'
    | 'MISSING_ENGINE'
    | 'ENGINE_VERSION'
    | 'ENGINE_FAILED'
    | 'INVALID_REPORT'
    | 'IO'
    | 'INTERNAL';
  message: string;
};
export interface CheckResult {
  name: Check;
  engine: string | null;
  engineVersion: string | null;
  files: number;
  details: string[];
  status: 'passed' | 'failed' | 'skipped' | 'error';
}
export interface Report {
  schemaVersion: 1;
  version: string;
  command: Command | null;
  preset: Preset | null;
  maxWarnings: number | null;
  checks: CheckResult[];
  diagnostics: Diagnostic[];
  failures: Failure[];
  changedFiles: string[];
  summary: { errors: number; warnings: number; toolErrors: number };
  exitCode: 0 | 1 | 2;
}
