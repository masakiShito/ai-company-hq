import path from 'node:path';
import { z } from 'zod';

const projectNameSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);
const repositorySchema = z.string().regex(/^[^/\s]+\/[^/\s]+$/);

const projectSchema = z
  .object({
    repo: repositorySchema,
    path: z
      .string()
      .min(1)
      .refine((value) => !path.isAbsolute(value), 'path must be relative'),
    merge: z.enum(['auto', 'president']).default('president'),
  })
  .strict();

export const projectRegistrySchema = z
  .object({
    projects: z.record(projectNameSchema, projectSchema),
  })
  .strict()
  .superRefine((registry, context) => {
    const repositories = new Set<string>();

    for (const [name, project] of Object.entries(registry.projects)) {
      const repository = project.repo.toLowerCase();
      if (repositories.has(repository)) {
        context.addIssue({
          code: 'custom',
          message: 'repo must be unique (case-insensitive)',
          path: ['projects', name, 'repo'],
        });
      }
      repositories.add(repository);
    }
  });

export type ProjectRegistry = z.infer<typeof projectRegistrySchema>;
