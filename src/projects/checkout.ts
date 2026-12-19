import path from 'node:path';
import type { RunGit } from './git.js';
import { runGit as defaultRunGit } from './git.js';

export interface TrustedCheckout {
  root: string;
  headSha: string;
}

export function verifyTrustedCheckout(
  cwd: string,
  runGit: RunGit = defaultRunGit,
): TrustedCheckout {
  const root = path.resolve(runGit(['rev-parse', '--show-toplevel'], cwd));
  runGit(['fetch', 'origin', 'main'], root);

  const headSha = runGit(['rev-parse', 'HEAD'], root);
  const mainSha = runGit(['rev-parse', 'origin/main'], root);
  if (headSha !== mainSha) {
    throw new Error('Execution checkout HEAD does not match origin/main');
  }

  const status = runGit(
    ['status', '--porcelain', '--untracked-files=all'],
    root,
  );
  if (status !== '') {
    throw new Error('Execution checkout has uncommitted changes');
  }

  return { root, headSha };
}
