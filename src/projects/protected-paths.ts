const headquartersRepository = 'masakiShito/ai-company-hq';

const protectedBasenames = new Set([
  'claude.md',
  'claude.local.md',
  'agents.md',
  'agents.override.md',
]);
const protectedDirectoryNames = new Set(['.claude', '.codex']);
const allProjectRootFiles = new Set(['.mcp.json', 'docs/conventions.md']);
const headquartersRootFiles = new Set([
  'projects.json',
  'package.json',
  'package-lock.json',
  'eslint.config.js',
  'vitest.config.ts',
  'tsconfig.json',
  'scripts/codex-run.sh',
  'scripts/codex-parallel.sh',
  'docs/requirements/multi-project.md',
]);

function isPathOrDescendant(filePath: string, protectedPath: string): boolean {
  return filePath === protectedPath || filePath.startsWith(`${protectedPath}/`);
}

export function isProtectedPath(filePath: string, repo: string): boolean {
  const normalized = filePath.replaceAll('\\', '/').toLowerCase();
  const segments = normalized.split('/');
  const basename = segments.at(-1) ?? '';

  if (
    protectedBasenames.has(basename) ||
    segments.some((segment) => protectedDirectoryNames.has(segment)) ||
    allProjectRootFiles.has(normalized) ||
    isPathOrDescendant(normalized, '.github/workflows')
  ) {
    return true;
  }

  if (repo.toLowerCase() !== headquartersRepository.toLowerCase()) {
    return false;
  }

  return (
    headquartersRootFiles.has(normalized) ||
    isPathOrDescendant(normalized, 'src/projects')
  );
}
