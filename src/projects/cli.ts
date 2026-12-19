import { resolveProject } from './resolve.js';
import { formatError } from './errors.js';

const name = process.argv[2];

try {
  if (!name || process.argv.length !== 3) {
    throw new Error('Usage: npm run -s project -- <project-name>');
  }
  process.stdout.write(`${JSON.stringify(resolveProject(name))}\n`);
} catch (error) {
  process.stderr.write(`${formatError(error)}\n`);
  process.exitCode = 1;
}
