import fs from 'node:fs';
import path from 'node:path';
import type { RunGit } from './git.js';
import { runGit as defaultRunGit } from './git.js';
import { projectRegistrySchema } from './schema.js';

export interface ResolvedProject {
  name: string;
  repo: string;
  path: string;
  merge: 'auto' | 'president';
  worktreeRoot: string;
  logDirectory: string;
}

interface ResolveProjectOptions {
  cwd?: string;
  runGit?: RunGit;
  readFile?: (filePath: string) => string;
}

function normalizeGitHubRepository(remote: string): string | undefined {
  const value = remote.trim();
  const match =
    /^git@github\.com:([^/\s\\?#]+)\/([^/\s\\?#]+?)(?:\.git)?$/i.exec(value) ??
    /^https:\/\/(?:[^/@\s\\?#]+@)?github\.com\/([^/\s\\?#]+)\/([^/\s\\?#]+?)(?:\.git)?\/?$/i.exec(
      value,
    ) ??
    /^ssh:\/\/git@github\.com\/([^/\s\\?#]+)\/([^/\s\\?#]+?)(?:\.git)?\/?$/i.exec(
      value,
    );
  return match ? `${match[1]}/${match[2]}`.toLowerCase() : undefined;
}

export function resolveProject(
  name: string,
  options: ResolveProjectOptions = {},
): ResolvedProject {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const git = options.runGit ?? defaultRunGit;
  const readFile =
    options.readFile ??
    ((filePath: string) => fs.readFileSync(filePath, 'utf8'));
  const headquartersRoot = path.resolve(
    git(['rev-parse', '--show-toplevel'], cwd),
  );
  const registryPath = path.join(headquartersRoot, 'projects.json');
  const registry = projectRegistrySchema.parse(
    JSON.parse(readFile(registryPath)),
  );

  if (!Object.hasOwn(registry.projects, name)) {
    throw new Error(`Unknown project: ${name}`);
  }

  const project = registry.projects[name];
  const projectPath = path.resolve(headquartersRoot, project.path);
  let repositoryRoot: string;
  try {
    repositoryRoot = path.resolve(
      git(['rev-parse', '--show-toplevel'], projectPath),
    );
  } catch (error) {
    throw new Error(
      `Failed to inspect project "${name}" at path: ${projectPath}`,
      { cause: error },
    );
  }
  if (repositoryRoot !== projectPath) {
    throw new Error(
      `Project path is not a Git repository root: ${projectPath}`,
    );
  }

  const origin = git(['remote', 'get-url', 'origin'], projectPath);
  if (normalizeGitHubRepository(origin) !== project.repo.toLowerCase()) {
    throw new Error(`Project origin does not match registry: ${project.repo}`);
  }

  const pushUrls = git(
    ['remote', 'get-url', '--push', '--all', 'origin'],
    projectPath,
  ).split(/\r?\n/);
  if (
    pushUrls.some(
      (pushUrl) =>
        normalizeGitHubRepository(pushUrl) !== project.repo.toLowerCase(),
    )
  ) {
    throw new Error(
      `Project push URL does not match registry: ${project.repo}`,
    );
  }

  return {
    name,
    repo: project.repo,
    path: projectPath,
    merge: project.merge,
    worktreeRoot: path.resolve(headquartersRoot, '..', 'wt', name),
    logDirectory: path.resolve(headquartersRoot, 'logs', 'codex', name),
  };
}
