import { describe, expect, it } from 'vitest';
import { formatError } from './errors.js';

describe('formatError', () => {
  it('includes the original error from a failed project inspection', () => {
    const gitError = new Error('fatal: not a git repository');
    const inspectionError = new Error('Failed to inspect project "app"', {
      cause: gitError,
    });

    expect(formatError(inspectionError)).toBe(
      'Failed to inspect project "app"\nCaused by: fatal: not a git repository',
    );
  });
});
