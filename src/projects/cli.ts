import { resolveProject } from './resolve.js';

const name = process.argv[2];

try {
  if (!name || process.argv.length !== 3) {
    throw new Error('Usage: npm run -s project -- <project-name>');
  }
  process.stdout.write(`${JSON.stringify(resolveProject(name))}\n`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
