import { execFileSync } from 'node:child_process';

export type RunGh = (args: readonly string[], cwd: string) => string;

export const runGh: RunGh = (args, cwd) =>
  execFileSync('gh', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
