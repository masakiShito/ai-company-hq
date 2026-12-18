import { execFileSync } from 'node:child_process';

export type RunGit = (args: readonly string[], cwd: string) => string;

export const runGit: RunGit = (args, cwd) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
