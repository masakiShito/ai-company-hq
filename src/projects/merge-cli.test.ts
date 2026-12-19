import { describe, expect, it, vi } from 'vitest';
import type { MergeDecision } from './merge-gate.js';
import { runMergeGateCli, runMergePrCli } from './merge-cli.js';

function commandIo() {
  return { stdout: vi.fn(), stderr: vi.fn() };
}

const auto: MergeDecision = {
  decision: 'auto',
  headSha: 'abc',
  reasons: [],
};
const president: MergeDecision = {
  decision: 'president',
  headSha: 'abc',
  reasons: ['protected file'],
};

describe('merge command CLIs', () => {
  it.each([
    ['auto', auto, 0],
    ['president', president, 3],
  ] as const)(
    'merge-gate returns the %s exit code',
    (_name, decision, code) => {
      const io = commandIo();

      expect(runMergeGateCli(['app', '12'], () => decision, io)).toBe(code);
      expect(io.stdout).toHaveBeenCalledWith(`${JSON.stringify(decision)}\n`);
      expect(io.stderr).not.toHaveBeenCalled();
    },
  );

  it('returns 1 without stdout when evaluation errors', () => {
    const io = commandIo();

    expect(
      runMergeGateCli(
        ['app', '12'],
        () => {
          throw new Error('cannot decide');
        },
        io,
      ),
    ).toBe(1);
    expect(io.stdout).not.toHaveBeenCalled();
    expect(io.stderr).toHaveBeenCalledWith('cannot decide\n');
  });

  it('merge-pr returns nonzero for a president decision', () => {
    const io = commandIo();

    expect(runMergePrCli(['app', '12'], () => president, io)).toBe(3);
  });

  it('rejects invalid arguments without executing the command', () => {
    const io = commandIo();
    const execute = vi.fn(() => auto);

    expect(runMergeGateCli(['app', '1x'], execute, io)).toBe(1);
    expect(execute).not.toHaveBeenCalled();
  });
});
