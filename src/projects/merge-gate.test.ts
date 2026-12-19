import { describe, expect, it, vi } from 'vitest';
import type { RunGh } from './command.js';
import type { RunGit } from './git.js';
import { evaluateMergeGate } from './merge-gate.js';
import type { ResolvedProject } from './resolve.js';

const project: ResolvedProject = {
  name: 'app',
  repo: 'owner/app',
  path: '/app',
  merge: 'auto',
  worktreeRoot: '/wt/app',
  logDirectory: '/logs/app',
};
const headSha = 'a'.repeat(40);

const trustedGit: RunGit = vi.fn((args) => {
  const command = args.join(' ');
  if (command === 'rev-parse --show-toplevel') return '/company';
  if (command === 'fetch origin main') return '';
  if (command === 'rev-parse HEAD' || command === 'rev-parse origin/main') {
    return 'main-sha';
  }
  if (command === 'status --porcelain --untracked-files=all') return '';
  throw new Error(`Unexpected Git call: ${command}`);
});

function file(filename: string, extra: object = {}): object {
  return { filename, status: 'modified', ...extra };
}

function ghForPages(
  pages: object[][],
  headShas: string[] = [headSha, headSha],
): RunGh {
  let headIndex = 0;
  return vi.fn((args) => {
    const endpoint = args[1] ?? '';
    if (!endpoint.includes('/files?')) {
      const sha = headShas[headIndex];
      headIndex += 1;
      return JSON.stringify({ head: { sha } });
    }
    const page = Number(
      new URL(endpoint, 'https://example.test').searchParams.get('page'),
    );
    return JSON.stringify(pages[page - 1] ?? []);
  });
}

function evaluate(runGh: RunGh, resolved = project) {
  return evaluateMergeGate('app', 12, {
    cwd: '/execution',
    runGit: trustedGit,
    runGh,
    resolveProject: () => resolved,
  });
}

describe('evaluateMergeGate', () => {
  it('returns auto for an unprotected change', () => {
    expect(evaluate(ghForPages([[file('src/app.ts')]]))).toEqual({
      decision: 'auto',
      headSha,
      reasons: [],
    });
  });

  it('returns president when the project requires it', () => {
    const result = evaluate(ghForPages([[]]), {
      ...project,
      merge: 'president',
    });

    expect(result.decision).toBe('president');
    expect(result.reasons).toContain('project requires president merge');
  });

  it('checks both paths of a rename', () => {
    const result = evaluate(
      ghForPages([
        [
          file('docs/old-conventions.md', {
            status: 'renamed',
            previous_filename: 'docs/CONVENTIONS.md',
          }),
        ],
      ]),
    );

    expect(result.decision).toBe('president');
    expect(result.reasons).toContain('protected file: docs/CONVENTIONS.md');
  });

  it('fetches every page when there are more than 100 files', () => {
    const firstPage = Array.from({ length: 100 }, (_, index) =>
      file(`src/file-${index}.ts`),
    );
    const gh = ghForPages([firstPage, [file('nested/AGENTS.md')]]);

    expect(evaluate(gh).decision).toBe('president');
    expect(gh).toHaveBeenCalledWith(
      ['api', 'repos/owner/app/pulls/12/files?per_page=100&page=2'],
      '/app',
    );
  });

  it('returns president when 3000 files are reached', () => {
    const fullPage = Array.from({ length: 100 }, (_, index) =>
      file(`src/file-${index}.ts`),
    );
    const result = evaluate(
      ghForPages(Array.from({ length: 30 }, () => fullPage)),
    );

    expect(result.decision).toBe('president');
    expect(result.reasons).toContain(
      'changed files reached the GitHub API limit of 3000',
    );
  });

  it('errors if the head SHA changes while files are fetched', () => {
    expect(() =>
      evaluate(ghForPages([[]], ['b'.repeat(40), 'c'.repeat(40)])),
    ).toThrow('head changed');
  });

  it('does not return auto for malformed GitHub data', () => {
    const gh: RunGh = vi.fn((args) =>
      args[1]?.includes('/files?')
        ? JSON.stringify([{ status: 'modified' }])
        : JSON.stringify({ head: { sha: headSha } }),
    );

    expect(() => evaluate(gh)).toThrow();
  });

  it('does not return auto when a renamed file has no previous path', () => {
    expect(() =>
      evaluate(ghForPages([[{ filename: 'src/new.ts', status: 'renamed' }]])),
    ).toThrow('previous_filename');
  });
});
