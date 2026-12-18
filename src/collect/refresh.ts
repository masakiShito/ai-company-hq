export interface PeriodBoundary {
  start: string;
  end: string;
}

/** Determines whether an explicit refresh or an in-progress period requires fresh data. */
export function shouldRefreshPeriod(
  refresh: boolean,
  period: PeriodBoundary,
  now = new Date(),
): boolean {
  const timestamp = now.getTime();

  return (
    refresh ||
    (timestamp >= Date.parse(period.start) &&
      timestamp < Date.parse(period.end))
  );
}
