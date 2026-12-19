import { runMergeGateCli } from './merge-cli.js';

process.exitCode = runMergeGateCli(process.argv.slice(2));
