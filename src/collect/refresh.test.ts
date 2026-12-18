import { describe, expect, it } from 'vitest';

import { createTokyoDayPeriod } from '../daily.js';
import { createTokyoMonthPeriod } from '../monthly.js';
import { shouldRefreshPeriod } from './refresh.js';

const NOW = new Date('2026-11-27T03:00:00.000Z');

describe('shouldRefreshPeriod', () => {
  it.each([
    ['today', createTokyoDayPeriod('2026-11-27')],
    ['this month', createTokyoMonthPeriod('2026-11')],
  ])('refreshes %s without an explicit refresh option', (_label, period) => {
    expect(shouldRefreshPeriod(false, period, NOW)).toBe(true);
  });

  it.each([
    ['a past day', createTokyoDayPeriod('2026-11-01')],
    ['last month', createTokyoMonthPeriod('2026-10')],
  ])(
    'uses the cache for %s without an explicit refresh option',
    (_label, period) => {
      expect(shouldRefreshPeriod(false, period, NOW)).toBe(false);
    },
  );

  it('honors an explicit refresh for a completed period', () => {
    expect(
      shouldRefreshPeriod(true, createTokyoDayPeriod('2026-11-01'), NOW),
    ).toBe(true);
  });
});
