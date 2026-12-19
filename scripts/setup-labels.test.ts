import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const repositoryRoot = path.resolve(import.meta.dirname, '..');
const scriptPath = path.join(repositoryRoot, 'scripts', 'setup-labels.sh');

const labels = [
  ['status:todo', 'ededed', '未着手'],
  ['status:in-progress', '1d76db', 'Codexが実装中'],
  ['status:review', 'fbca04', 'レビュー待ち'],
  ['status:changes-requested', 'd93f0b', '差し戻し中'],
  ['status:approved', '0e8a16', '承認済み・社長のマージ待ち'],
  ['status:question', 'cc317c', '社長の回答待ち'],
  ['status:escalated', 'b60205', '自動解決不可・社長の判断が必要'],
];

describe('setup-labels.sh', () => {
  let temporaryDirectory: string;
  let commandDirectory: string;
  let callDirectory: string;

  beforeEach(() => {
    temporaryDirectory = mkdtempSync(path.join(tmpdir(), 'setup-labels-'));
    commandDirectory = path.join(temporaryDirectory, 'bin');
    callDirectory = path.join(temporaryDirectory, 'calls');

    mkdirSync(commandDirectory);
    mkdirSync(callDirectory);

    writeFileSync(
      path.join(commandDirectory, 'gh'),
      `#!/usr/bin/env bash
printf '%s\\t' "$@" >> "$CALL_DIRECTORY/gh"
printf '\\n' >> "$CALL_DIRECTORY/gh"
`,
    );
    chmodSync(path.join(commandDirectory, 'gh'), 0o755);
  });

  afterEach(() => {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  });

  function run(project?: string) {
    return spawnSync('bash', [scriptPath, ...(project ? [project] : [])], {
      cwd: repositoryRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        CALL_DIRECTORY: callDirectory,
        PATH: `${commandDirectory}:${process.env.PATH}`,
      },
    });
  }

  it('creates the seven labels in the resolved project repository', () => {
    const result = run('hq');

    expect(result).toMatchObject({ status: 0, stdout: 'labels ready\n' });

    const calls = readFileSync(path.join(callDirectory, 'gh'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => line.split('\t').filter(Boolean));
    expect(calls).toEqual(
      labels.map(([name, color, description]) => [
        'label',
        'create',
        name,
        '--repo',
        'masakiShito/ai-company-hq',
        '--color',
        color,
        '--description',
        description,
        '--force',
      ]),
    );
  });

  it('resolves hq when the project name is omitted', () => {
    const result = run();

    expect(result.status).toBe(0);
    expect(
      readFileSync(path.join(callDirectory, 'gh'), 'utf8').split('\n'),
    ).toHaveLength(8);
  });

  it('does not call gh when project resolution fails', () => {
    const result = run('missing');

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unknown project: missing');
    expect(existsSync(path.join(callDirectory, 'gh'))).toBe(false);
  });
});
