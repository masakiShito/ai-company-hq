import { describe, expect, it } from 'vitest';
import { isProtectedPath } from './protected-paths.js';

const headquarters = 'MASAKISHITO/AI-COMPANY-HQ';
const other = 'owner/app';

describe('isProtectedPath', () => {
  it.each([
    'CLAUDE.md',
    'nested/claude.md',
    'nested/CLAUDE.local.md',
    'nested/AGENTS.md',
    'nested/AGENTS.override.md',
    '.claude/settings.json',
    'nested/.codex/config.toml',
    '.mcp.json',
    'docs/CONVENTIONS.md',
    '.github/workflows/check.yml',
  ])('protects %s in every repository', (filePath) => {
    expect(isProtectedPath(filePath, other)).toBe(true);
  });

  it.each([
    'projects.json',
    'package.json',
    'package-lock.json',
    'eslint.config.js',
    'vitest.config.ts',
    'tsconfig.json',
    'scripts/codex-run.sh',
    'scripts/codex-parallel.sh',
    'src/projects/merge-gate.ts',
    'docs/requirements/multi-project.md',
  ])(
    'protects headquarters-only path %s based on the repository',
    (filePath) => {
      expect(isProtectedPath(filePath, headquarters)).toBe(true);
      expect(isProtectedPath(filePath, other)).toBe(false);
    },
  );

  it.each([
    'CLAUDE.md.bak',
    'docs/CONVENTIONS.md.bak',
    '.github/workflows-old/check.yml',
    'src/projects-old/gate.ts',
    'package.json.bak',
    'characters/AGENTS.md.txt',
  ])('does not protect a prefix-only match %s', (filePath) => {
    expect(isProtectedPath(filePath, headquarters)).toBe(false);
  });
});
