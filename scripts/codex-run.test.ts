import { spawnSync } from 'node:child_process';
import { constants } from 'node:fs';
import {
  access,
  mkdtemp,
  mkdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const repositoryRoot = path.resolve(import.meta.dirname, '..');
const scriptPath = path.join(repositoryRoot, 'scripts', 'codex-run.sh');

interface Fixture {
  root: string;
  bin: string;
  project: string;
  worktree: string;
  commonGit: string;
  otherCommonGit: string;
  logDirectory: string;
  runtimeTmp: string;
  prompt: string;
  codexArgs: string;
  npmArgs: string;
  caffeinateArgs: string;
  caffeinatePid: string;
}

let fixture: Fixture;

async function executable(filePath: string, contents: string): Promise<void> {
  await writeFile(filePath, contents, { mode: 0o755 });
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function run(
  args: string[],
  overrides: NodeJS.ProcessEnv = {},
): ReturnType<typeof spawnSync> {
  const projectJson = JSON.stringify({
    name: args.length === 4 ? args[0] : 'hq',
    path: fixture.project,
    logDirectory: fixture.logDirectory,
  });
  return spawnSync('/bin/bash', [scriptPath, ...args], {
    cwd: repositoryRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${fixture.bin}:${process.env.PATH ?? ''}`,
      PROJECT_JSON: projectJson,
      PROJECT_PATH: fixture.project,
      WORKTREE_PATH: fixture.worktree,
      PROJECT_GIT_COMMON: fixture.commonGit,
      WORKTREE_GIT_COMMON: fixture.commonGit,
      CODEX_ARGS_FILE: fixture.codexArgs,
      NPM_ARGS_FILE: fixture.npmArgs,
      CAFFEINATE_ARGS_FILE: fixture.caffeinateArgs,
      CAFFEINATE_PID_FILE: fixture.caffeinatePid,
      CODEX_CAFFEINATE_COMMAND: path.join(fixture.bin, 'caffeinate'),
      CODEX_POLL_INTERVAL_SEC: '0.05',
      CODEX_TERMINATION_GRACE_SEC: '0',
      TMPDIR: fixture.runtimeTmp,
      ...overrides,
    },
  });
}

async function expectCaffeinateStopped(): Promise<void> {
  const pid = Number((await readFile(fixture.caffeinatePid, 'utf8')).trim());
  expect(Number.isInteger(pid)).toBe(true);
  expect(() => process.kill(pid, 0)).toThrow();
}

beforeEach(async () => {
  const root = await realpath(
    await mkdtemp(path.join(tmpdir(), 'codex-run-test-')),
  );
  fixture = {
    root,
    bin: path.join(root, 'bin'),
    project: path.join(root, 'project'),
    worktree: path.join(root, 'worktree'),
    commonGit: path.join(root, 'project.git'),
    otherCommonGit: path.join(root, 'other.git'),
    logDirectory: path.join(root, 'logs', 'codex', 'app'),
    runtimeTmp: path.join(root, 'tmp'),
    prompt: path.join(root, 'prompt.md'),
    codexArgs: path.join(root, 'codex-args'),
    npmArgs: path.join(root, 'npm-args'),
    caffeinateArgs: path.join(root, 'caffeinate-args'),
    caffeinatePid: path.join(root, 'caffeinate-pid'),
  };
  await Promise.all([
    mkdir(fixture.bin, { recursive: true }),
    mkdir(fixture.project, { recursive: true }),
    mkdir(fixture.worktree, { recursive: true }),
    mkdir(path.join(fixture.commonGit, 'hooks'), { recursive: true }),
    mkdir(fixture.otherCommonGit, { recursive: true }),
    mkdir(fixture.runtimeTmp, { recursive: true }),
    writeFile(fixture.prompt, 'Implement the issue.'),
  ]);

  await executable(
    path.join(fixture.bin, 'npm'),
    `#!/bin/bash
printf '%s\n' "$@" > "$NPM_ARGS_FILE"
last=""
for arg in "$@"; do last="$arg"; done
if [ "$last" = "unknown" ]; then
  echo "Unknown project: unknown" >&2
  exit 1
fi
printf '%s\n' "$PROJECT_JSON"
`,
  );
  await executable(
    path.join(fixture.bin, 'git'),
    `#!/bin/bash
repository="$2"
operation="$4"
if [ "$operation" = "--show-toplevel" ] && [ "$repository" = "$WORKTREE_PATH" ]; then
  printf '%s\n' "$WORKTREE_PATH"
elif [ "$operation" = "--git-common-dir" ] && [ "$repository" = "$PROJECT_PATH" ]; then
  printf '%s\n' "$PROJECT_GIT_COMMON"
elif [ "$operation" = "--git-common-dir" ] && [ "$repository" = "$WORKTREE_PATH" ]; then
  printf '%s\n' "$WORKTREE_GIT_COMMON"
else
  exit 1
fi
`,
  );
  await executable(
    path.join(fixture.bin, 'codex'),
    `#!/bin/bash
printf '%s\n' "$@" > "$CODEX_ARGS_FILE"
case "\${CODEX_FAKE_MODE:-success}" in
  success) echo "fake codex succeeded"; exit 0 ;;
  error) echo "fake codex failed"; exit 7 ;;
  timeout)
    trap 'exit 143' TERM
    while true; do sleep 1; done
    ;;
esac
`,
  );
  await executable(
    path.join(fixture.bin, 'caffeinate'),
    `#!/bin/bash
printf '%s\n' "$@" > "$CAFFEINATE_ARGS_FILE"
printf '%s\n' "$$" > "$CAFFEINATE_PID_FILE"
trap 'exit 0' TERM INT HUP
target="$3"
while kill -0 "$target" 2>/dev/null; do sleep 0.01; done
`,
  );
});

afterEach(async () => {
  await rm(fixture.root, { recursive: true, force: true });
});

describe('codex-run.sh', () => {
  it('resolves a project and grants only the required write locations', async () => {
    const result = run(['app', '63', fixture.worktree, fixture.prompt], {
      PROJECT_GIT_COMMON: path.relative(fixture.project, fixture.commonGit),
    });

    expect(result.status).toBe(0);
    expect(await readFile(fixture.npmArgs, 'utf8')).toBe(
      'run\n-s\nproject\n--\napp\n',
    );
    const args = (await readFile(fixture.codexArgs, 'utf8')).split('\n');
    expect(args).toContain('--cd');
    expect(args).toContain(fixture.worktree);
    expect(args).toContain('--strict-config');
    expect(args).not.toContain('--sandbox');
    expect(args).not.toContain('--add-dir');
    expect(args).toContain('default_permissions=codex-run');
    expect(args).toContain('permissions.codex-run.network.enabled=true');
    const filesystem = args.find((argument) =>
      argument.startsWith('permissions.codex-run.filesystem='),
    );
    expect(filesystem).toBeDefined();
    const writes = [...(filesystem ?? '').matchAll(/"([^"]+)"="write"/g)].map(
      (match) => match[1],
    );
    expect(writes).toEqual([
      fixture.worktree,
      fixture.commonGit,
      '/tmp',
      fixture.runtimeTmp,
    ]);
    expect(filesystem).toContain(`"${fixture.commonGit}/hooks"="read"`);
    expect(filesystem).toContain(`"${fixture.commonGit}/config"="read"`);
    expect(result.stdout).toMatch(
      new RegExp(`LOG: ${fixture.logDirectory}/issue-63-\\d{8}-\\d{6}\\.log`),
    );
    expect(await readFile(fixture.caffeinateArgs, 'utf8')).toMatch(
      /^-i\n-w\n\d+\n$/,
    );
    await expectCaffeinateStopped();
  });

  it('treats the legacy three arguments as hq and propagates an error', async () => {
    const result = run(['63', fixture.worktree, fixture.prompt], {
      CODEX_FAKE_MODE: 'error',
    });

    expect(result.status).toBe(7);
    expect(await readFile(fixture.npmArgs, 'utf8')).toBe(
      'run\n-s\nproject\n--\nhq\n',
    );
    await expectCaffeinateStopped();
  });

  it('keeps exit 124 on timeout and stops caffeinate', async () => {
    const result = run(['app', '63', fixture.worktree, fixture.prompt], {
      CODEX_FAKE_MODE: 'timeout',
      CODEX_IDLE_TIMEOUT_SEC: '0',
    });

    expect(result.status).toBe(124);
    expect(result.stdout).toContain('EXIT: 124');
    expect(result.stdout).toContain('TIMEOUT:');
    await expectCaffeinateStopped();
  });

  it('works when caffeinate is unavailable', () => {
    const result = run(['app', '63', fixture.worktree, fixture.prompt], {
      CODEX_CAFFEINATE_COMMAND: path.join(fixture.bin, 'missing-caffeinate'),
    });

    expect(result.status).toBe(0);
  });

  it('rejects an unknown project before starting Codex', async () => {
    const result = run(['unknown', '63', fixture.worktree, fixture.prompt]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Unknown project: unknown');
    expect(await exists(fixture.codexArgs)).toBe(false);
  });

  it('rejects a worktree from another repository before starting Codex', async () => {
    const result = run(['app', '63', fixture.worktree, fixture.prompt], {
      WORKTREE_GIT_COMMON: fixture.otherCommonGit,
    });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('リポジトリに属していません');
    expect(await exists(fixture.codexArgs)).toBe(false);
  });

  it('rejects a missing prompt before starting Codex', async () => {
    const result = run([
      'app',
      '63',
      fixture.worktree,
      path.join(fixture.root, 'missing.md'),
    ]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('指示ファイルが見つかりません');
    expect(await exists(fixture.codexArgs)).toBe(false);
  });
});
