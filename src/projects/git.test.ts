import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runGit } from './git.js';

vi.mock('node:child_process', () => ({
  execFileSync: vi.fn(() => '/repository\n'),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('runGit', () => {
  it('does not pass repository-selecting Git environment variables', () => {
    vi.stubEnv('GIT_DIR', '/other/.git');
    vi.stubEnv('GIT_WORK_TREE', '/other');
    vi.stubEnv('GIT_COMMON_DIR', '/other/.git');
    vi.stubEnv('GIT_INDEX_FILE', '/other/.git/index');

    expect(runGit(['rev-parse', '--show-toplevel'], '/repository')).toBe(
      '/repository',
    );
    expect(execFileSync).toHaveBeenCalledWith(
      'git',
      ['rev-parse', '--show-toplevel'],
      expect.objectContaining({
        env: expect.not.objectContaining({
          GIT_DIR: expect.anything(),
          GIT_WORK_TREE: expect.anything(),
          GIT_COMMON_DIR: expect.anything(),
          GIT_INDEX_FILE: expect.anything(),
        }),
      }),
    );
  });
});
