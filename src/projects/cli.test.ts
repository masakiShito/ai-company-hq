import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repositoryRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  encoding: 'utf8',
}).trim();
const tsxPath = path.join(repositoryRoot, 'node_modules', '.bin', 'tsx');

describe('project CLI', () => {
  it('prints a resolved project as JSON', () => {
    const result = spawnSync(tsxPath, ['src/projects/cli.ts', 'hq'], {
      cwd: repositoryRoot,
      encoding: 'utf8',
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      name: 'hq',
      repo: 'masakiShito/ai-company-hq',
      path: repositoryRoot,
      merge: 'auto',
      worktreeRoot: path.resolve(repositoryRoot, '..', 'wt', 'hq'),
      logDirectory: path.resolve(repositoryRoot, 'logs', 'codex', 'hq'),
    });
  });

  it('prints errors only to stderr and exits with status 1', () => {
    const result = spawnSync(tsxPath, ['src/projects/cli.ts', 'constructor'], {
      cwd: repositoryRoot,
      encoding: 'utf8',
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Unknown project: constructor');
  });
});
