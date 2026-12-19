import { describe, expect, it, vi } from 'vitest';
import type { RunGh } from './command.js';
import type { MergeDecision } from './merge-gate.js';
import { BranchDeletionFailedError, mergePullRequest } from './merge-pr.js';
import type { ResolvedProject } from './resolve.js';

const auto: MergeDecision = {
  decision: 'auto',
  headSha: 'checked-sha',
  reasons: [],
};
const president: MergeDecision = {
  decision: 'president',
  headSha: 'checked-sha',
  reasons: ['protected file: AGENTS.md'],
};
const project: ResolvedProject = {
  name: 'app',
  repo: 'owner/app',
  path: '/app',
  merge: 'auto',
  worktreeRoot: '/wt/app',
  logDirectory: '/logs/app',
};

function options(decision: MergeDecision, runGh: RunGh) {
  return {
    cwd: '/company',
    runGh,
    evaluateMergeGate: vi.fn(() => decision),
    resolveProject: vi.fn(() => project),
  };
}

describe('mergePullRequest', () => {
  it('passes the exact checked SHA to gh pr merge', () => {
    const runGh: RunGh = vi.fn(() => '');

    expect(mergePullRequest('app', 12, options(auto, runGh))).toBe(auto);
    expect(runGh).toHaveBeenCalledWith(
      [
        'pr',
        'merge',
        '12',
        '--repo',
        'owner/app',
        '--squash',
        '--delete-branch',
        '--match-head-commit',
        'checked-sha',
      ],
      '/app',
    );
  });

  it('does not call gh for a president decision', () => {
    const runGh: RunGh = vi.fn();

    expect(mergePullRequest('app', 12, options(president, runGh))).toBe(
      president,
    );
    expect(runGh).not.toHaveBeenCalled();
  });

  it('does not call gh when evaluation errors', () => {
    const runGh: RunGh = vi.fn();
    const configured = options(auto, runGh);
    configured.evaluateMergeGate.mockImplementation(() => {
      throw new Error('evaluation failed');
    });

    expect(() => mergePullRequest('app', 12, configured)).toThrow(
      'evaluation failed',
    );
    expect(runGh).not.toHaveBeenCalled();
  });

  it('reports a merged PR as a branch deletion failure', () => {
    const mergeError = new Error('gh pr merge failed');
    const runGh: RunGh = vi.fn((args) => {
      if (args[1] === 'merge') throw mergeError;
      return 'MERGED';
    });

    expect(() => mergePullRequest('app', 12, options(auto, runGh))).toThrow(
      BranchDeletionFailedError,
    );
    expect(runGh).toHaveBeenLastCalledWith(
      [
        'pr',
        'view',
        '12',
        '--repo',
        'owner/app',
        '--json',
        'state',
        '--jq',
        '.state',
      ],
      '/app',
    );
  });

  it('rethrows a merge failure when the PR was not merged', () => {
    const mergeError = new Error('gh pr merge failed');
    const runGh: RunGh = vi.fn((args) => {
      if (args[1] === 'merge') throw mergeError;
      return 'OPEN';
    });

    expect(() => mergePullRequest('app', 12, options(auto, runGh))).toThrow(
      mergeError,
    );
  });
});
