import { spawn, spawnSync } from 'node:child_process';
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
  worktreeGit: string;
  otherWorktree: string;
  logDirectory: string;
  runtimeTmp: string;
  prompt: string;
  codexArgs: string;
  codexPid: string;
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

function git(args: string[]): string {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

function environment(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: `${fixture.bin}:${process.env.PATH ?? ''}`,
    PROJECT_JSON: JSON.stringify({
      name: 'app',
      path: fixture.project,
      logDirectory: fixture.logDirectory,
    }),
    CODEX_ARGS_FILE: fixture.codexArgs,
    CODEX_PID_FILE: fixture.codexPid,
    NPM_ARGS_FILE: fixture.npmArgs,
    CAFFEINATE_ARGS_FILE: fixture.caffeinateArgs,
    CAFFEINATE_PID_FILE: fixture.caffeinatePid,
    CODEX_CAFFEINATE_COMMAND: path.join(fixture.bin, 'caffeinate'),
    CODEX_POLL_INTERVAL_SEC: '0.05',
    CODEX_TERMINATION_GRACE_SEC: '0',
    TMPDIR: fixture.runtimeTmp,
    ...overrides,
  };
}

function run(
  args: string[],
  overrides: NodeJS.ProcessEnv = {},
): ReturnType<typeof spawnSync> {
  return spawnSync('/bin/bash', [scriptPath, ...args], {
    cwd: repositoryRoot,
    encoding: 'utf8',
    env: environment(overrides),
  });
}

async function waitForFile(filePath: string): Promise<void> {
  const deadline = Date.now() + 5000;
  while (!(await exists(filePath))) {
    if (Date.now() >= deadline) {
      throw new Error(`Timed out waiting for ${filePath}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function expectProcessStopped(pidFile: string): Promise<void> {
  const pid = Number((await readFile(pidFile, 'utf8')).trim());
  expect(Number.isInteger(pid)).toBe(true);
  expect(() => process.kill(pid, 0)).toThrow();
}

beforeEach(async () => {
  const root = await realpath(
    await mkdtemp(path.join(tmpdir(), 'codex-run-test-')),
  );
  const project = path.join(root, 'project');
  const worktree = path.join(root, 'worktree');
  const otherProject = path.join(root, 'other-project');
  const otherWorktree = path.join(root, 'other-worktree');

  await mkdir(project);
  git(['init', '-q', project]);
  git(['-C', project, 'config', 'user.name', 'Codex Run Test']);
  git(['-C', project, 'config', 'user.email', 'codex-run@example.invalid']);
  await writeFile(path.join(project, 'README.md'), 'test repository\n');
  git(['-C', project, 'add', 'README.md']);
  git(['-C', project, 'commit', '-q', '-m', 'test: initial commit']);
  git([
    '-C',
    project,
    'worktree',
    'add',
    '-q',
    '-b',
    'test-worktree',
    worktree,
  ]);

  await mkdir(otherProject);
  git(['init', '-q', otherProject]);
  git(['-C', otherProject, 'config', 'user.name', 'Codex Run Test']);
  git([
    '-C',
    otherProject,
    'config',
    'user.email',
    'codex-run@example.invalid',
  ]);
  await writeFile(path.join(otherProject, 'README.md'), 'other repository\n');
  git(['-C', otherProject, 'add', 'README.md']);
  git(['-C', otherProject, 'commit', '-q', '-m', 'test: initial commit']);
  git([
    '-C',
    otherProject,
    'worktree',
    'add',
    '-q',
    '-b',
    'other-worktree',
    otherWorktree,
  ]);

  fixture = {
    root,
    bin: path.join(root, 'bin'),
    project,
    worktree,
    commonGit: await realpath(path.join(project, '.git')),
    worktreeGit: await realpath(
      git(['-C', worktree, 'rev-parse', '--absolute-git-dir']),
    ),
    otherWorktree,
    logDirectory: path.join(root, 'logs', 'codex', 'app'),
    runtimeTmp: path.join(root, 'tmp'),
    prompt: path.join(root, 'prompt.md'),
    codexArgs: path.join(root, 'codex-args'),
    codexPid: path.join(root, 'codex-pid'),
    npmArgs: path.join(root, 'npm-args'),
    caffeinateArgs: path.join(root, 'caffeinate-args'),
    caffeinatePid: path.join(root, 'caffeinate-pid'),
  };
  await Promise.all([
    mkdir(fixture.bin),
    mkdir(fixture.runtimeTmp),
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
    path.join(fixture.bin, 'codex'),
    `#!/bin/bash
printf '%s\n' "$@" > "$CODEX_ARGS_FILE"
printf '%s\n' "$$" > "$CODEX_PID_FILE"
case "\${CODEX_FAKE_MODE:-success}" in
  success) echo "fake codex succeeded"; exit 0 ;;
  error) echo "fake codex failed"; exit 7 ;;
  timeout)
    trap 'exit 143' TERM INT HUP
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
  it('uses real linked-worktree paths and grants only the required permissions', async () => {
    const result = run(['app', '63', fixture.worktree, fixture.prompt]);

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
      fixture.worktreeGit,
      '/tmp',
      fixture.runtimeTmp,
    ]);
    expect(filesystem).toContain('":root"="read"');
    for (const protectedPath of [
      path.join(fixture.commonGit, 'hooks'),
      path.join(fixture.commonGit, 'config'),
      path.join(fixture.commonGit, 'config.worktree'),
      path.join(fixture.worktreeGit, 'commondir'),
      path.join(fixture.worktreeGit, 'gitdir'),
      path.join(fixture.worktreeGit, 'config.worktree'),
    ]) {
      expect(filesystem).toContain(`"${protectedPath}"="read"`);
    }
    expect(result.stdout).toMatch(
      new RegExp(`LOG: ${fixture.logDirectory}/issue-63-\\d{8}-\\d{6}\\.log`),
    );
    expect(await readFile(fixture.caffeinateArgs, 'utf8')).toMatch(
      /^-i\n-w\n\d+\n$/,
    );
    await expectProcessStopped(fixture.caffeinatePid);
  });

  it('makes the repository read-only in consult mode', async () => {
    const result = run([
      '--consult',
      'app',
      '63',
      fixture.worktree,
      fixture.prompt,
    ]);

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/LOG: .*\/design-63-/);
    const filesystem = (await readFile(fixture.codexArgs, 'utf8'))
      .split('\n')
      .find((arg) => arg.startsWith('permissions.codex-run.filesystem='));
    const writes = [...(filesystem ?? '').matchAll(/"([^"]+)"="write"/g)].map(
      (match) => match[1],
    );
    expect(writes).toEqual(['/tmp', fixture.runtimeTmp]);
    expect(filesystem).toContain(`"${fixture.worktree}"="read"`);
    expect(filesystem).toContain(`"${fixture.commonGit}"="read"`);
    expect(filesystem).toContain(`"${fixture.worktreeGit}"="read"`);
  });

  it('treats the legacy three arguments as hq and propagates an error', async () => {
    const result = run(['63', fixture.worktree, fixture.prompt], {
      CODEX_FAKE_MODE: 'error',
    });

    expect(result.status).toBe(7);
    expect(result.stdout).toMatch(/HANDOFF: claude\n$/);
    expect(await readFile(fixture.npmArgs, 'utf8')).toBe(
      'run\n-s\nproject\n--\nhq\n',
    );
    await expectProcessStopped(fixture.caffeinatePid);
  });

  it('keeps exit 124 on timeout and stops caffeinate', async () => {
    const result = run(['app', '63', fixture.worktree, fixture.prompt], {
      CODEX_FAKE_MODE: 'timeout',
      CODEX_IDLE_TIMEOUT_SEC: '0',
    });

    expect(result.status).toBe(124);
    expect(result.stdout).toContain('EXIT: 124');
    expect(result.stdout).toContain('TIMEOUT:');
    expect(result.stdout).toMatch(/HANDOFF: claude\n$/);
    await expectProcessStopped(fixture.codexPid);
    await expectProcessStopped(fixture.caffeinatePid);
  });

  it.each([
    ['SIGINT', 130],
    ['SIGTERM', 143],
    ['SIGHUP', 143],
  ] as const)('stops Codex and caffeinate on %s', async (signal, status) => {
    const child = spawn(
      '/bin/bash',
      [scriptPath, 'app', '63', fixture.worktree, fixture.prompt],
      {
        cwd: repositoryRoot,
        env: environment({ CODEX_FAKE_MODE: 'timeout' }),
        stdio: 'ignore',
      },
    );
    await waitForFile(fixture.codexPid);
    await waitForFile(fixture.caffeinatePid);
    child.kill(signal);
    const exit = await new Promise<number | null>((resolve) => {
      child.once('close', resolve);
    });

    expect(exit).toBe(status);
    await expectProcessStopped(fixture.codexPid);
    await expectProcessStopped(fixture.caffeinatePid);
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

  it('rejects a linked worktree from another real repository', async () => {
    const result = run(['app', '63', fixture.otherWorktree, fixture.prompt]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('リポジトリに属していません');
    expect(result.stdout).not.toContain('HANDOFF');
    expect(await exists(fixture.codexArgs)).toBe(false);
  });

  it('rejects the main repository instead of a linked worktree', async () => {
    const result = run(['app', '63', fixture.project, fixture.prompt]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('linked worktree');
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

  it.each(['quote"path', 'line\nbreak'])(
    'rejects a path containing an unsupported character: %j',
    async (name) => {
      const runtimeTmp = path.join(fixture.root, name);
      await mkdir(runtimeTmp);
      const result = run(['app', '63', fixture.worktree, fixture.prompt], {
        TMPDIR: runtimeTmp,
      });

      expect(result.status).toBe(2);
      expect(result.stderr).toContain('引用符または改行');
      expect(await exists(fixture.codexArgs)).toBe(false);
    },
  );

  it('exits 2 when permission construction fails', async () => {
    const countFile = path.join(fixture.root, 'node-count');
    await executable(
      path.join(fixture.bin, 'node'),
      `#!/bin/bash
count=0
if [ -f "$NODE_COUNT_FILE" ]; then count=$(<"$NODE_COUNT_FILE"); fi
count=$((count + 1))
printf '%s\n' "$count" > "$NODE_COUNT_FILE"
if [ "$count" -eq 3 ]; then exit 1; fi
exec "$REAL_NODE" "$@"
`,
    );
    const result = run(['app', '63', fixture.worktree, fixture.prompt], {
      NODE_COUNT_FILE: countFile,
      REAL_NODE: process.execPath,
    });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('ファイル権限を組み立てられません');
    expect(await exists(fixture.codexArgs)).toBe(false);
  });
});
