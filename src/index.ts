import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import { runDaily, type DailyDependencies } from './daily.js';
import { runMonthly } from './monthly.js';

const MonthSchema = z
  .string()
  .regex(/^\d{4}-(?:0[1-9]|1[0-2])$/u, 'month must use YYYY-MM format');
const CliArgumentsSchema = z.union([
  z.tuple([z.literal('daily'), z.iso.date()]),
  z.tuple([z.literal('monthly'), MonthSchema]),
]);
const CliOptionsSchema = z.array(z.enum(['--dry-run', '--refresh']));

function parseCliArguments(args: readonly string[]) {
  const options = CliOptionsSchema.parse(
    args.filter((argument) => argument.startsWith('--')),
  );
  const parsed = CliArgumentsSchema.parse(
    args.filter((argument) => !argument.startsWith('--')),
  );

  return {
    command: parsed[0],
    period: parsed[1],
    options: {
      dryRun: options.includes('--dry-run'),
      refresh: options.includes('--refresh'),
    },
  };
}

export async function runCli(
  args: readonly string[],
  dependencies: DailyDependencies & {
    errorOutput?: (contents: string) => void;
  } = {},
): Promise<number> {
  try {
    const parsed = parseCliArguments(args);
    if (parsed.command === 'daily') {
      await runDaily(parsed.period, parsed.options, dependencies);
    } else {
      await runMonthly(parsed.period, parsed.options, dependencies);
    }
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    (
      dependencies.errorOutput ?? ((contents) => process.stderr.write(contents))
    )(`newsletter: ${message}\n`);
    return 1;
  }
}

const entryPoint = process.argv[1];
if (
  entryPoint !== undefined &&
  import.meta.url === pathToFileURL(entryPoint).href
) {
  process.exitCode = await runCli(process.argv.slice(2));
}
