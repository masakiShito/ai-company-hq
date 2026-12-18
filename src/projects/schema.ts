import path from 'node:path';
import { z } from 'zod';

const projectNamePattern = /^[a-z][a-z0-9-]*$/;
const projectNameSchema = z.string().regex(projectNamePattern);
const repositorySchema = z.string().regex(/^(?!.*\.git$)[^/\s]+\/[^/\s]+$/i);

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

const projectsSchema = z.preprocess(
  (value, context) => {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      for (const name of Object.keys(value)) {
        if (!projectNamePattern.test(name)) {
          context.addIssue({
            code: 'custom',
            message: 'Invalid project name',
            path: [name],
          });
        }
      }
    }
    return value;
  },
  z.record(projectNameSchema, projectSchema),
);

export const projectRegistrySchema = z
  .object({
    projects: projectsSchema,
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
