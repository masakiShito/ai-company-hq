import type { RunGh } from './command.js';
import { runGh as defaultRunGh } from './command.js';
import type { RunGit } from './git.js';
import type { MergeDecision } from './merge-gate.js';
import { evaluateMergeGate as defaultEvaluateMergeGate } from './merge-gate.js';
import type { ResolvedProject } from './resolve.js';
import { resolveProject as defaultResolveProject } from './resolve.js';

export class BranchDeletionFailedError extends Error {}

interface MergePullRequestOptions {
  cwd?: string;
  runGit?: RunGit;
  runGh?: RunGh;
  evaluateMergeGate?: (
    projectName: string,
    pr: number,
    options: { cwd: string; runGit?: RunGit; runGh: RunGh },
  ) => MergeDecision;
  resolveProject?: (
    name: string,
    options: { cwd: string; runGit?: RunGit },
  ) => ResolvedProject;
}

export function mergePullRequest(
  projectName: string,
  pr: number,
  options: MergePullRequestOptions = {},
): MergeDecision {
  const cwd = options.cwd ?? process.cwd();
  const runGh = options.runGh ?? defaultRunGh;
  const evaluateMergeGate =
    options.evaluateMergeGate ?? defaultEvaluateMergeGate;
  const decision = evaluateMergeGate(projectName, pr, {
    cwd,
    runGit: options.runGit,
    runGh,
  });
  if (decision.decision !== 'auto') {
    return decision;
  }

  const resolveProject = options.resolveProject ?? defaultResolveProject;
  const project = resolveProject(projectName, {
    cwd,
    runGit: options.runGit,
  });

  try {
    runGh(
      [
        'pr',
        'merge',
        String(pr),
        '--repo',
        project.repo,
        '--squash',
        '--delete-branch',
        '--match-head-commit',
        decision.headSha,
      ],
      project.path,
    );
  } catch (mergeError) {
    let state: string;
    try {
      state = runGh(
        [
          'pr',
          'view',
          String(pr),
          '--repo',
          project.repo,
          '--json',
          'state',
          '--jq',
          '.state',
        ],
        project.path,
      );
    } catch (stateError) {
      throw new Error(
        `Merge failed (${mergeError instanceof Error ? mergeError.message : String(mergeError)}) and pull request state could not be checked`,
        { cause: stateError },
      );
    }
    if (state === 'MERGED') {
      throw new BranchDeletionFailedError(
        'Pull request was merged, but branch deletion failed',
        { cause: mergeError },
      );
    }
    throw mergeError;
  }

  return decision;
}
