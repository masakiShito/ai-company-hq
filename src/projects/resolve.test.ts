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
  pushUrls = origin,
): RunGit {
  return vi.fn((args, cwd) => {
    if (args[0] === 'rev-parse') {
      return cwd === '/execution/path' ? headquartersRoot : repositoryRoot;
    }
    if (args.join(' ') === 'remote get-url origin') {
      return origin;
    }
    if (args.join(' ') === 'remote get-url --push --all origin') {
      return pushUrls;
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
    'https:github.com/masakiShito/ai-company-hq',
    'https:/github.com/masakiShito/ai-company-hq',
    'https:\\\\github.com\\masakiShito\\ai-company-hq',
    'https://github.com:8443/owner/repository',
    'ssh://git@github.com:2222/owner/repository',
    'https://github.com/owner/repository?x=1',
    'https://github.com/owner/repository#x',
    'https://github.com/evil/../owner/repository',
    'https://github.com@evil.com/owner/repository',
    'https://github.com.evil.com/owner/repository',
    'https://github.com/owner/repository/extra',
  ])('rejects a non-matching origin: %s', (origin) => {
    expect(() =>
      resolveProject('app', {
        cwd: '/execution/path',
        runGit: gitReturning(origin),
        readFile: () => registry(),
      }),
    ).toThrow('Project origin does not match registry');
  });

  it('rejects the project when any push URL does not match', () => {
    expect(() =>
      resolveProject('app', {
        cwd: '/execution/path',
        runGit: gitReturning(
          'https://github.com/owner/repository',
          headquartersRoot,
          [
            'git@github.com:owner/repository.git',
            'https://evil.example/owner/repository',
          ].join('\n'),
        ),
        readFile: () => registry(),
      }),
    ).toThrow('Project push URL does not match registry');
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

  it.each([
    ['a symbolic link to the repository root', '/company/real-app'],
    ['a path with different letter casing', '/Company/app'],
  ])('rejects %s', (_description, repositoryRoot) => {
    expect(() =>
      resolveProject('app', {
        cwd: '/execution/path',
        runGit: gitReturning(
          'https://github.com/owner/repository',
          repositoryRoot,
        ),
        readFile: () => registry('app'),
      }),
    ).toThrow('Project path is not a Git repository root');
  });

  it('reports the project name and path when the path cannot be inspected', () => {
    const git = gitReturning('https://github.com/owner/repository');
    vi.mocked(git).mockImplementation((args, cwd) => {
      if (cwd === '/execution/path') {
        return headquartersRoot;
      }
      throw new Error(`spawnSync git ENOENT: ${args.join(' ')}`);
    });

    expect(() =>
      resolveProject('app', {
        cwd: '/execution/path',
        runGit: git,
        readFile: () => registry('missing'),
      }),
    ).toThrow('Failed to inspect project "app" at path: /company/missing');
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
