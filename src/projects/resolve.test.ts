import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { RunGit } from './git.js';
import { resolveProject } from './resolve.js';

const headquartersRoot = path.resolve('/company');

function registry(originPath = '.', merge?: 'auto' | 'president'): string {
  return JSON.stringify({
    projects: {
      app: {
        repo: 'Owner/Repository',
        path: originPath,
        ...(merge ? { merge } : {}),
      },
    },
  });
}

function gitReturning(
  origin: string,
  repositoryRoot = headquartersRoot,
): RunGit {
  return vi.fn((args, cwd) => {
    if (args[0] === 'rev-parse') {
      return cwd === '/execution/path' ? headquartersRoot : repositoryRoot;
    }
    if (args.join(' ') === 'remote get-url origin') {
      return origin;
    }
    throw new Error(`Unexpected Git call: ${args.join(' ')}`);
  });
}

describe('resolveProject', () => {
  it('resolves the project and derived absolute paths', () => {
    const result = resolveProject('app', {
      cwd: '/execution/path',
      runGit: gitReturning('https://github.com/owner/repository.git'),
      readFile: () => registry('.', 'auto'),
    });

    expect(result).toEqual({
      name: 'app',
      repo: 'Owner/Repository',
      path: headquartersRoot,
      merge: 'auto',
      worktreeRoot: path.resolve(headquartersRoot, '..', 'wt', 'app'),
      logDirectory: path.resolve(headquartersRoot, 'logs', 'codex', 'app'),
    });
  });

  it('uses president as the default merge mode', () => {
    const result = resolveProject('app', {
      cwd: '/execution/path',
      runGit: gitReturning('git@github.com:OWNER/REPOSITORY'),
      readFile: () => registry(),
    });

    expect(result.merge).toBe('president');
  });

  it.each([
    'https://github.com/OWNER/REPOSITORY',
    'https://github.com/owner/repository.git',
    'git@github.com:OWNER/REPOSITORY.git',
    'ssh://git@github.com/owner/repository',
    'ssh://git@github.com/OWNER/REPOSITORY.git',
  ])('accepts a matching GitHub origin: %s', (origin) => {
    expect(() =>
      resolveProject('app', {
        cwd: '/execution/path',
        runGit: gitReturning(origin),
        readFile: () => registry(),
      }),
    ).not.toThrow();
  });

  it.each([
    'https://gitlab.com/owner/repository',
    'git@gitlab.com:owner/repository.git',
    'ssh://owner@github.com/owner/repository',
    'https://github.com/owner/another',
  ])('rejects a non-matching origin: %s', (origin) => {
    expect(() =>
      resolveProject('app', {
        cwd: '/execution/path',
        runGit: gitReturning(origin),
        readFile: () => registry(),
      }),
    ).toThrow('Project origin does not match registry');
  });

  it('rejects a path that is not the repository root', () => {
    expect(() =>
      resolveProject('app', {
        cwd: '/execution/path',
        runGit: gitReturning(
          'https://github.com/owner/repository',
          path.resolve('/company/parent'),
        ),
        readFile: () => registry('child'),
      }),
    ).toThrow('Project path is not a Git repository root');
  });

  it.each(['missing', 'constructor'])('rejects unknown project %s', (name) => {
    const git = gitReturning('https://github.com/owner/repository');

    expect(() =>
      resolveProject(name, {
        cwd: '/execution/path',
        runGit: git,
        readFile: () => registry(),
      }),
    ).toThrow(`Unknown project: ${name}`);
    expect(git).toHaveBeenCalledTimes(1);
  });
});
