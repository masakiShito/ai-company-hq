import { spawn, spawnSync } from 'node:child_process';
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let root: string;
let script: string;
let logs: string;
let state: string;

function environment(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: `${path.join(root, 'bin')}:${process.env.PATH ?? ''}`,
    PROJECT_JSON: JSON.stringify({
      worktreeRoot: path.join(root, 'wt'),
      logDirectory: logs,
    }),
    STATE: state,
    ...overrides,
  };
}

function run(args: string[], overrides: NodeJS.ProcessEnv = {}) {
  return spawnSync('/bin/bash', [script, ...args], {
    encoding: 'utf8',
    env: environment(overrides),
  });
}

async function waitForFile(filePath: string): Promise<void> {
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      await access(filePath);
      return;
    } catch {
      if (Date.now() >= deadline) throw new Error(`Timed out: ${filePath}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
}

beforeEach(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'codex-parallel-')));
  logs = path.join(root, 'logs');
  state = path.join(root, 'state');
  script = path.join(root, 'scripts', 'codex-parallel.sh');
  await Promise.all(
    ['bin', 'logs', 'state', 'scripts', 'wt/1', 'wt/2', 'wt/3', 'wt/4'].map(
      (directory) => mkdir(path.join(root, directory), { recursive: true }),
    ),
  );
  await copyFile(
    path.resolve(import.meta.dirname, 'codex-parallel.sh'),
    script,
  );
  for (const issue of [1, 2, 3, 4]) {
    await writeFile(path.join(logs, `prompt-${issue}.md`), 'do it');
  }
  await writeFile(
    path.join(root, 'bin', 'npm'),
    '#!/bin/bash\nprintf "%s\\n" "$PROJECT_JSON"\n',
    { mode: 0o755 },
  );
  // 全員がそろうまで終わらない偽物。順番に動かすと時間切れで失敗する
  await writeFile(
    path.join(root, 'scripts', 'codex-run.sh'),
    `#!/bin/bash
printf '%s\n' "$@" > "$STATE/args-$$"
[ "$1" = "--consult" ] && shift
issue="$2"
trap 'touch "$STATE/stopped-$issue"; exit 143' TERM
touch "$STATE/started-$issue"
if [ -n "\${HANG:-}" ]; then while true; do sleep 0.05; done; fi
for _ in $(seq 100); do
  [ "$(ls "$STATE" | grep -c started)" -ge "\${EXPECTED:-1}" ] && break
  sleep 0.05
done
[ "$(ls "$STATE" | grep -c started)" -ge "\${EXPECTED:-1}" ] || exit 99
if [ "$issue" = "\${REJECT:-}" ]; then echo "HANDOFF: claude"; echo rejected; exit 2; fi
if [ "$issue" = "\${BREAK:-}" ]; then echo broken; echo "HANDOFF: claude"; exit 7; fi
echo "done $issue"
`,
    { mode: 0o755 },
  );
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('codex-parallel.sh', () => {
  it('runs all issues at the same time', () => {
    const result = run(['app', '1', '2', '3'], { EXPECTED: '3' });

    expect(result.status).toBe(0);
    for (const issue of [1, 2, 3]) {
      expect(result.stdout).toContain(`done ${issue}`);
      expect(result.stdout).toContain(
        `RESULT: issue=${issue} exit=0 handoff=no`,
      );
    }
  });

  it('reports a handoff without hiding the successful issue', () => {
    const result = run(['app', '1', '2'], { BREAK: '2' });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('RESULT: issue=1 exit=0 handoff=no');
    expect(result.stdout).toContain('RESULT: issue=2 exit=7 handoff=claude');
  });

  it('does not take a handoff line in the middle of the output', () => {
    const result = run(['app', '1'], { REJECT: '1' });

    expect(result.stdout).toContain('RESULT: issue=1 exit=2 handoff=no');
  });

  it('passes consult mode and the named prompt', async () => {
    await writeFile(path.join(logs, 'design-1-r1.md'), 'consult');
    const result = run(['--consult', 'app', '1:design-1-r1.md']);

    expect(result.status).toBe(0);
    const [file] = (await readdir(state)).filter((name) =>
      name.startsWith('args-'),
    );
    expect(await readFile(path.join(state, file), 'utf8')).toBe(
      `--consult\napp\n1\n${root}/wt/1\n${logs}/design-1-r1.md\n`,
    );
  });

  it.each([
    [['app', '1', '2', '3', '4'], '3 件まで'],
    [['app', '1', '1'], '同じ Issue'],
    [['app', 'x'], '数字'],
    [['app', '1', '9'], 'worktree が見つかりません'],
    [['app', '1:missing.md'], '指示ファイルが見つかりません'],
    [['app', '1:../prompt-1.md'], 'ファイル名で指定'],
  ])('rejects %j before starting anything', async (args, message) => {
    const result = run(args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(message);
    expect(await readdir(state)).toEqual([]);
  });

  it('stops every child on SIGTERM', async () => {
    const child = spawn('/bin/bash', [script, 'app', '1', '2'], {
      env: environment({ HANG: '1' }),
      stdio: 'ignore',
    });
    await waitForFile(path.join(state, 'started-1'));
    await waitForFile(path.join(state, 'started-2'));
    child.kill('SIGTERM');
    const exit = await new Promise<number | null>((resolve) => {
      child.once('close', resolve);
    });

    expect(exit).toBe(143);
    expect(await readdir(state)).toEqual(
      expect.arrayContaining(['stopped-1', 'stopped-2']),
    );
  });
});
