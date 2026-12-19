import { describe, expect, it, vi } from 'vitest';
import type { RunGit } from './git.js';
import { verifyTrustedCheckout } from './checkout.js';

function gitWith(status = '', head = 'abc', main = 'abc'): RunGit {
  return vi.fn((args) => {
    const command = args.join(' ');
    if (command === 'rev-parse --show-toplevel') return '/company';
    if (command === 'fetch origin main') return '';
    if (command === 'rev-parse HEAD') return head;
    if (command === 'rev-parse origin/main') return main;
    if (command === 'status --porcelain --untracked-files=all') return status;
    throw new Error(`Unexpected Git call: ${command}`);
  });
}

describe('verifyTrustedCheckout', () => {
  it('fetches origin/main and accepts a matching clean checkout', () => {
    const git = gitWith();

    expect(verifyTrustedCheckout('/execution', git)).toEqual({
      root: '/company',
      headSha: 'abc',
    });
    expect(git).toHaveBeenCalledWith(['fetch', 'origin', 'main'], '/company');
    expect(git).toHaveBeenCalledWith(
      ['status', '--porcelain', '--untracked-files=all'],
      '/company',
    );
  });

  it('rejects a checkout whose HEAD differs from fetched origin/main', () => {
    expect(() =>
      verifyTrustedCheckout('/execution', gitWith('', 'a', 'b')),
    ).toThrow('HEAD does not match origin/main');
  });

  it.each([' M tracked.ts', '?? untracked.ts'])(
    'rejects uncommitted status %s',
    (status) => {
      expect(() =>
        verifyTrustedCheckout('/execution', gitWith(status)),
      ).toThrow('uncommitted changes');
    },
  );
});
