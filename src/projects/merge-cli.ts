import { formatError } from './errors.js';
import type { MergeDecision } from './merge-gate.js';
import { evaluateMergeGate } from './merge-gate.js';
import { mergePullRequest } from './merge-pr.js';

interface CommandIo {
  stdout: (value: string) => void;
  stderr: (value: string) => void;
}

const processIo: CommandIo = {
  stdout: (value) => process.stdout.write(value),
  stderr: (value) => process.stderr.write(value),
};

function parseArguments(args: readonly string[], command: string) {
  const [projectName, prText, ...extra] = args;
  if (!projectName || !prText || extra.length > 0 || !/^\d+$/.test(prText)) {
    throw new Error(
      `Usage: npm run -s ${command} -- <project-name> <pull-request-number>`,
    );
  }
  return { projectName, pr: Number(prText) };
}

function runDecisionCommand(
  args: readonly string[],
  command: string,
  execute: (projectName: string, pr: number) => MergeDecision,
  io: CommandIo,
): number {
  try {
    const { projectName, pr } = parseArguments(args, command);
    const result = execute(projectName, pr);
    io.stdout(`${JSON.stringify(result)}\n`);
    return result.decision === 'auto' ? 0 : 3;
  } catch (error) {
    io.stderr(`${formatError(error)}\n`);
    return 1;
  }
}

export function runMergeGateCli(
  args: readonly string[],
  execute: (
    projectName: string,
    pr: number,
  ) => MergeDecision = evaluateMergeGate,
  io: CommandIo = processIo,
): number {
  return runDecisionCommand(args, 'merge-gate', execute, io);
}

export function runMergePrCli(
  args: readonly string[],
  execute: (
    projectName: string,
    pr: number,
  ) => MergeDecision = mergePullRequest,
  io: CommandIo = processIo,
): number {
  return runDecisionCommand(args, 'merge-pr', execute, io);
}
