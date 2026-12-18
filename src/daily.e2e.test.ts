import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RawCache } from './collect/cache.js';
import type { GhApiClient } from './collect/gh-client.js';
import { createTokyoDayPeriod } from './daily.js';
import { FactsSchema } from './facts/index.js';
import { runCli } from './index.js';
import type { ClaudeClient } from './write/index.js';

const repository = 'octo/example';
const issues = [
  {
    number: 7,
    title: 'Tokyo day issue',
    state: 'open',
    created_at: '2026-11-06T15:00:00Z',
    closed_at: null,
    user: { login: 'pm' },
    labels: [],
  },
  {
    number: 8,
    title: 'Previous day issue',
    state: 'open',
    created_at: '2026-11-06T14:59:59Z',
    closed_at: null,
    user: { login: 'pm' },
    labels: [],
  },
];
const pullRequests = [
  {
    number: 9,
    title: 'Daily CLI',
    state: 'closed',
    created_at: '2026-11-07T01:00:00Z',
    closed_at: '2026-11-07T03:00:00Z',
    merged_at: '2026-11-07T03:00:00Z',
    user: { login: 'engineer' },
    merged_by: { login: 'president' },
    head: { ref: 'feat/daily-cli' },
    labels: [],
  },
];

function createGitHubMock(): {
  client: GhApiClient;
  api: ReturnType<typeof vi.fn<GhApiClient['api']>>;
} {
  const api = vi.fn<GhApiClient['api']>(async (endpoint) => {
    if (endpoint.includes('issues?state=all')) return issues;
    if (endpoint.includes('pulls?state=all')) return pullRequests;
    if (endpoint.includes('issues/comments')) return [];
    if (endpoint.includes('pulls/comments')) return [];
    if (endpoint.includes('pulls/9/reviews')) {
      return [
        {
          submitted_at: '2026-11-07T02:00:00Z',
          user: { login: 'reviewer' },
          state: 'APPROVED',
          body: 'Approved',
        },
      ];
    }
    if (endpoint.includes('/timeline')) return [];
    throw new Error(`Unexpected gh api endpoint: ${endpoint}`);
  });
  return { client: { api }, api };
}

function createMemoryCache(): RawCache {
  const values = new Map<string, unknown>();
  return {
    get: async (key) => values.get(key),
    set: async (key, value) => {
      values.set(key, value);
    },
  };
}

function createCachedDataMock(savedAt: Date): {
  cache: RawCache;
  get: ReturnType<typeof vi.fn<RawCache['get']>>;
} {
  const get = vi.fn<RawCache['get']>(async (endpoint, savedAtOrAfter) => {
    if (savedAtOrAfter !== undefined && savedAt < savedAtOrAfter) {
      return undefined;
    }
    if (endpoint.includes('issues?state=all')) return issues;
    if (endpoint.includes('pulls?state=all')) return pullRequests;
    return [];
  });
  return {
    cache: {
      get,
      set: vi.fn<RawCache['set']>(async () => undefined),
    },
    get,
  };
}

describe('daily CLI E2E', () => {
  let temporaryDirectory: string;
  let configPath: string;

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'newsletter-e2e-'));
    configPath = path.join(temporaryDirectory, 'company.config.json');
    await writeFile(
      configPath,
      JSON.stringify({
        name: 'Test Company',
        timezone: 'Asia/Tokyo',
        autonomousSince: '2026-11-08T00:00:00Z',
        repos: [repository],
      }),
      'utf8',
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    await rm(temporaryDirectory, { recursive: true, force: true });
  });

  it('mocks gh api and claude -p to generate a verified daily report', async () => {
    const github = createGitHubMock();
    const generate = vi.fn<ClaudeClient['generate']>(
      async () => '# Daily\nIssue #7 and PR #9',
    );
    const outputDirectory = path.join(temporaryDirectory, 'issues', 'daily');
    const errors: string[] = [];

    const exitCode = await runCli(['daily', '2026-11-07'], {
      configPath,
      charactersDirectory: 'characters',
      outputDirectory,
      githubClient: github.client,
      cache: createMemoryCache(),
      claude: { generate },
      errorOutput: (contents) => errors.push(contents),
    });

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(generate).toHaveBeenCalledOnce();
    expect(github.api).toHaveBeenCalled();
    await expect(
      readFile(path.join(outputDirectory, '2026-11-07.md'), 'utf8'),
    ).resolves.toBe('# Daily\nIssue #7 and PR #9');
  });

  it('prints facts as JSON without calling claude in dry-run mode', async () => {
    const github = createGitHubMock();
    const generate = vi.fn<ClaudeClient['generate']>();
    const output: string[] = [];

    const exitCode = await runCli(['daily', '2026-11-07', '--dry-run'], {
      configPath,
      githubClient: github.client,
      cache: createMemoryCache(),
      claude: { generate },
      output: (contents) => output.push(contents),
    });

    expect(exitCode).toBe(0);
    expect(generate).not.toHaveBeenCalled();
    const facts = FactsSchema.parse(JSON.parse(output.join('')));
    expect(facts.period).toEqual({ kind: 'daily', date: '2026-11-07' });
    expect(facts.issues.map(({ number }) => number)).toEqual([7]);
    expect(facts.pullRequests.map(({ number }) => number)).toEqual([9]);
    expect(facts.eventCandidates).toContainEqual(
      expect.objectContaining({
        kind: 'pull_request_merged',
        number: 9,
        speaker: 'president',
      }),
    );
  });

  it('bypasses cached data when --refresh is specified before the date', async () => {
    const github = createGitHubMock();
    const cached = createCachedDataMock(new Date('2026-11-01T15:00:00.000Z'));

    const exitCode = await runCli(
      ['daily', '--refresh', '2026-11-01', '--dry-run'],
      {
        configPath,
        githubClient: github.client,
        cache: cached.cache,
        output: () => undefined,
      },
    );

    expect(exitCode).toBe(0);
    expect(cached.get).not.toHaveBeenCalled();
    expect(github.api).toHaveBeenCalled();
  });

  it('bypasses cache saved before the end of an in-progress day', async () => {
    const github = createGitHubMock();
    const cached = createCachedDataMock(new Date('2026-11-27T03:00:00.000Z'));

    const exitCode = await runCli(['daily', '2026-11-27', '--dry-run'], {
      configPath,
      githubClient: github.client,
      cache: cached.cache,
      output: () => undefined,
    });

    expect(exitCode).toBe(0);
    expect(cached.get).toHaveBeenCalledWith(
      expect.any(String),
      new Date('2026-11-27T15:00:00.000Z'),
    );
    expect(github.api).toHaveBeenCalled();
  });

  it('bypasses cache saved before the end of a completed day', async () => {
    const github = createGitHubMock();
    const cached = createCachedDataMock(new Date('2026-11-01T14:59:59.000Z'));

    const exitCode = await runCli(['daily', '2026-11-01', '--dry-run'], {
      configPath,
      githubClient: github.client,
      cache: cached.cache,
      output: () => undefined,
    });

    expect(exitCode).toBe(0);
    expect(cached.get).toHaveBeenCalled();
    expect(github.api).toHaveBeenCalled();
  });

  it('uses cache saved exactly at the end of a completed day', async () => {
    const github = createGitHubMock();
    const cached = createCachedDataMock(new Date('2026-11-01T15:00:00.000Z'));

    const exitCode = await runCli(['daily', '2026-11-01', '--dry-run'], {
      configPath,
      githubClient: github.client,
      cache: cached.cache,
      output: () => undefined,
    });

    expect(exitCode).toBe(0);
    expect(cached.get).toHaveBeenCalled();
    expect(github.api).not.toHaveBeenCalled();
  });

  it('returns exit code 1 on repeated report validation failure', async () => {
    const github = createGitHubMock();
    const generate = vi.fn<ClaudeClient['generate']>(
      async () => 'Unknown issue #99',
    );
    const errors: string[] = [];

    const exitCode = await runCli(['daily', '2026-11-07'], {
      configPath,
      charactersDirectory: 'characters',
      outputDirectory: path.join(temporaryDirectory, 'issues', 'daily'),
      githubClient: github.client,
      cache: createMemoryCache(),
      claude: { generate },
      errorOutput: (contents) => errors.push(contents),
    });

    expect(exitCode).toBe(1);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(errors.join('')).toContain('numbers missing from facts: #99');
  });
});

describe('createTokyoDayPeriod', () => {
  it('uses midnight-to-midnight in Asia/Tokyo', () => {
    expect(createTokyoDayPeriod('2026-11-07')).toEqual({
      start: '2026-11-06T15:00:00.000Z',
      end: '2026-11-07T15:00:00.000Z',
    });
  });
});
