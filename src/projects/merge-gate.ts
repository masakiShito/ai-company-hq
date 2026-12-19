import { z } from 'zod';
import type { RunGh } from './command.js';
import { runGh as defaultRunGh } from './command.js';
import type { RunGit } from './git.js';
import { runGit as defaultRunGit } from './git.js';
import { isProtectedPath } from './protected-paths.js';
import type { ResolvedProject } from './resolve.js';
import { resolveProject as defaultResolveProject } from './resolve.js';
import { verifyTrustedCheckout } from './checkout.js';

const pullRequestSchema = z.object({
  head: z.object({ sha: z.string().regex(/^[0-9a-f]{40}$/i) }),
});
const changedFileSchema = z
  .object({
    filename: z.string().min(1),
    status: z.enum([
      'added',
      'removed',
      'modified',
      'renamed',
      'copied',
      'changed',
      'unchanged',
    ]),
    previous_filename: z.string().min(1).optional(),
  })
  .refine(
    (file) => file.status !== 'renamed' || file.previous_filename !== undefined,
    { message: 'previous_filename is required for a renamed file' },
  );
const changedFilesSchema = z.array(changedFileSchema);

const filesPerPage = 100;
const maximumPages = 30;

export interface MergeDecision {
  decision: 'auto' | 'president';
  headSha: string;
  reasons: string[];
}

interface MergeGateOptions {
  cwd?: string;
  runGit?: RunGit;
  runGh?: RunGh;
  resolveProject?: (
    name: string,
    options: { cwd: string; runGit: RunGit },
  ) => ResolvedProject;
}

function parseJson(output: string): unknown {
  return JSON.parse(output) as unknown;
}

function getHeadSha(
  runGh: RunGh,
  project: ResolvedProject,
  pr: number,
): string {
  const response = runGh(
    ['api', `repos/${project.repo}/pulls/${pr}`],
    project.path,
  );
  return pullRequestSchema.parse(parseJson(response)).head.sha;
}

function getChangedPaths(
  runGh: RunGh,
  project: ResolvedProject,
  pr: number,
): { paths: string[]; reachedLimit: boolean } {
  const paths: string[] = [];

  for (let page = 1; page <= maximumPages; page += 1) {
    const response = runGh(
      [
        'api',
        `repos/${project.repo}/pulls/${pr}/files?per_page=${filesPerPage}&page=${page}`,
      ],
      project.path,
    );
    const files = changedFilesSchema.parse(parseJson(response));

    for (const file of files) {
      paths.push(file.filename);
      if (file.status === 'renamed' && file.previous_filename) {
        paths.push(file.previous_filename);
      }
    }

    if (files.length < filesPerPage) {
      return { paths, reachedLimit: false };
    }
  }

  return { paths, reachedLimit: true };
}

export function evaluateMergeGate(
  projectName: string,
  pr: number,
  options: MergeGateOptions = {},
): MergeDecision {
  if (!Number.isSafeInteger(pr) || pr <= 0) {
    throw new Error(`Invalid pull request number: ${pr}`);
  }

  const cwd = options.cwd ?? process.cwd();
  const runGit = options.runGit ?? defaultRunGit;
  const runGh = options.runGh ?? defaultRunGh;
  verifyTrustedCheckout(cwd, runGit);
  const resolveProject = options.resolveProject ?? defaultResolveProject;
  const project = resolveProject(projectName, { cwd, runGit });

  const initialHeadSha = getHeadSha(runGh, project, pr);
  const changed = getChangedPaths(runGh, project, pr);
  const finalHeadSha = getHeadSha(runGh, project, pr);
  if (initialHeadSha !== finalHeadSha) {
    throw new Error('Pull request head changed while files were being fetched');
  }

  const reasons: string[] = [];
  if (project.merge === 'president') {
    reasons.push('project requires president merge');
  }
  if (changed.reachedLimit) {
    reasons.push('changed files reached the GitHub API limit of 3000');
  }
  for (const filePath of new Set(changed.paths)) {
    if (isProtectedPath(filePath, project.repo)) {
      reasons.push(`protected file: ${filePath}`);
    }
  }

  return {
    decision: reasons.length === 0 ? 'auto' : 'president',
    headSha: initialHeadSha,
    reasons,
  };
}
