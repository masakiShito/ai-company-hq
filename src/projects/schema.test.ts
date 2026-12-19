import { describe, expect, it } from 'vitest';
import { projectRegistrySchema } from './schema.js';

describe('projectRegistrySchema', () => {
  it('defaults merge to president', () => {
    const registry = projectRegistrySchema.parse({
      projects: { app: { repo: 'owner/name', path: '../app' } },
    });

    expect(registry.projects.app?.merge).toBe('president');
  });

  it.each([
    [
      'an invalid project name',
      { projects: { Bad_name: { repo: 'owner/name', path: '.' } } },
    ],
    [
      'a project name starting with a hyphen',
      { projects: { '-app': { repo: 'owner/name', path: '.' } } },
    ],
    [
      'a project name starting with a number',
      { projects: { '1app': { repo: 'owner/name', path: '.' } } },
    ],
    [
      'an invalid repository',
      { projects: { app: { repo: 'name', path: '.' } } },
    ],
    [
      'a repository ending in .git',
      { projects: { app: { repo: 'owner/name.git', path: '.' } } },
    ],
    [
      'an invalid merge mode',
      { projects: { app: { repo: 'owner/name', path: '.', merge: 'yes' } } },
    ],
    [
      'an absolute path',
      { projects: { app: { repo: 'owner/name', path: '/app' } } },
    ],
    [
      'an unknown project field',
      { projects: { app: { repo: 'owner/name', path: '.', extra: true } } },
    ],
    ['an unknown root field', { projects: {}, extra: true }],
  ])('rejects %s', (_description, value) => {
    expect(() => projectRegistrySchema.parse(value)).toThrow();
  });

  it('rejects __proto__ as a project name before parsing the record', () => {
    const registry = JSON.parse(
      '{"projects":{"__proto__":{"repo":"bad"},"app":{"repo":"owner/name","path":"."}}}',
    );

    expect(() => projectRegistrySchema.parse(registry)).toThrow(
      'Invalid project name',
    );
  });

  it('rejects duplicate repositories case-insensitively', () => {
    expect(() =>
      projectRegistrySchema.parse({
        projects: {
          app: { repo: 'Owner/Name', path: '../app' },
          api: { repo: 'owner/name', path: '../api' },
        },
      }),
    ).toThrow('repo must be unique (case-insensitive)');
  });
});
