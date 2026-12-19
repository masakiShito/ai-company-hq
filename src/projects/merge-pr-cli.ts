import { runMergePrCli } from './merge-cli.js';

process.exitCode = runMergePrCli(process.argv.slice(2));
