import { z } from 'zod';
import { isImageReference } from './image-reference.js';
import { JobKind, JobStatus } from '../generated/prisma/enums.js';

/** Limits shared by validation and documentation. */
export const JOB_LIMITS = {
  nameMaxLength: 100,
  sourceCodeMaxLength: 100_000,
  timeoutSecondsMin: 1,
  timeoutSecondsMax: 300,
  /** Projects of several files */
  maxFiles: 50,
  maxPathLength: 200,
  maxProjectChars: 500_000,
  /** Docker jobs */
  imageMaxLength: 255,
  /** Command of a Docker job or of the mini terminal */
  commandMaxLength: 1000,
  archiveMaxBytes: 2 * 1024 ** 3,
} as const;

/** Text files that make sense in a CUDA project (the frontend accepts the same ones). */
const PROJECT_EXTENSIONS = ['.cu', '.cuh', '.h', '.hpp', '.c', '.cc', '.cpp', '.txt', '.md'];

/** Each part of a path: letters, digits, dots, dashes and underscores, not starting with a dot. */
const PATH_SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/**
 * Cleans the path of a project file ("src\\kernels.cu" -> "src/kernels.cu") and returns
 * null if it is not acceptable: absolute, with "..", hidden parts or strange characters,
 * an extension that is not source code, or inside "program" (the name of the compiled binary).
 * Whatever passes here can be written safely inside the job folder.
 */
export function cleanProjectPath(raw: string): string | null {
  const parts = raw.replace(/\\/g, '/').split('/');
  if (parts.some((part) => !PATH_SEGMENT.test(part))) return null;
  const clean = parts.join('/');
  if (clean.length > JOB_LIMITS.maxPathLength) return null;
  if (parts[0] === 'program') return null;
  if (!PROJECT_EXTENSIONS.some((ext) => clean.toLowerCase().endsWith(ext))) return null;
  return clean;
}

const projectFileSchema = z.object({
  path: z.string().transform((raw, ctx) => {
    const clean = cleanProjectPath(raw.trim());
    if (!clean) {
      ctx.addIssue({
        code: 'custom',
        message: `Invalid file path "${raw}": use a relative path to a .cu, .cuh, .h, .hpp, .c, .cc, .cpp, .txt or .md file`,
      });
      return z.NEVER;
    }
    return clean;
  }),
  content: z.string(),
});

export type ProjectFile = z.infer<typeof projectFileSchema>;

const nameSchema = z.string().trim().min(1).max(JOB_LIMITS.nameMaxLength);
const timeoutSchema = z
  .number()
  .int()
  .min(JOB_LIMITS.timeoutSecondsMin)
  .max(JOB_LIMITS.timeoutSecondsMax);

/**
 * A CUDA job: a single file (sourceCode) or a project (files).
 * In a project every .cu file is compiled together.
 */
const cudaJobSchema = z
  .object({
    kind: z.literal('CUDA'),
    name: nameSchema,
    sourceCode: z.string().min(1).max(JOB_LIMITS.sourceCodeMaxLength).optional(),
    files: z.array(projectFileSchema).min(1).max(JOB_LIMITS.maxFiles).optional(),
    timeoutSeconds: timeoutSchema.optional(),
  })
  .superRefine((job, ctx) => {
    if ((job.sourceCode === undefined) === (job.files === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['sourceCode'],
        message: 'Send either sourceCode (one file) or files (a project)',
      });
      return;
    }
    if (!job.files) return;

    const paths = job.files.map((file) => file.path);
    const repeated = paths.find((p, i) => paths.indexOf(p) !== i);
    if (repeated) {
      ctx.addIssue({ code: 'custom', path: ['files'], message: `${repeated} appears twice` });
    }
    if (!paths.some((p) => p.toLowerCase().endsWith('.cu'))) {
      ctx.addIssue({
        code: 'custom',
        path: ['files'],
        message: 'The project needs at least one .cu file',
      });
    }
    const total = job.files.reduce((sum, file) => sum + file.content.length, 0);
    if (total > JOB_LIMITS.maxProjectChars) {
      ctx.addIssue({
        code: 'custom',
        path: ['files'],
        message: `The project is too big (maximum ${JOB_LIMITS.maxProjectChars} characters)`,
      });
    }
  });

/** Command run inside the container. Empty means "the image's default command". */
const commandSchema = z
  .string()
  .trim()
  .max(JOB_LIMITS.commandMaxLength)
  .optional()
  .transform((command) => command || undefined);

/** A Docker job with an image published in a registry (Docker Hub, GHCR...). */
const dockerJobSchema = z.object({
  kind: z.literal('DOCKER'),
  name: nameSchema,
  image: z
    .string()
    .trim()
    .max(JOB_LIMITS.imageMaxLength)
    .refine(isImageReference, 'Invalid image name, e.g. nvidia/cuda:13.0.1-base-ubuntu24.04'),
  command: commandSchema,
  timeoutSeconds: timeoutSchema.optional(),
});

/**
 * Body accepted by POST /api/jobs. Without "kind" it is a CUDA job,
 * as the API accepted before Docker jobs existed.
 */
export const createJobSchema = z.preprocess(
  (body) =>
    body && typeof body === 'object' && !('kind' in body) ? { ...body, kind: 'CUDA' } : body,
  z.discriminatedUnion('kind', [cudaJobSchema, dockerJobSchema]),
);

/** The two kinds of job body, without the default "kind": for the API documentation (docs/openapi.ts). */
export const jobBodySchemas = { cuda: cudaJobSchema, docker: dockerJobSchema };

export type CreateJobInput = z.infer<typeof createJobSchema>;

/**
 * Text fields of POST /api/jobs/docker-archive (multipart/form-data).
 * Everything arrives as text, so the time limit is converted to a number.
 */
export const dockerArchiveJobSchema = z.object({
  name: nameSchema,
  timeoutSeconds: z.coerce.number().pipe(timeoutSchema).optional(),
  command: commandSchema,
});

export type DockerArchiveJobInput = z.infer<typeof dockerArchiveJobSchema>;

/** Orders in which the job lists can be sorted. */
export const JOB_SORTS = ['newest', 'oldest', 'longest', 'shortest', 'name'] as const;
export type JobSort = (typeof JOB_SORTS)[number];

/** Groups of statuses that the lists accept as a single filter value. */
export const STATUS_GROUPS = {
  active: ['PENDING', 'COMPILING', 'QUEUED', 'RUNNING'],
  errors: ['COMPILE_FAILED', 'FAILED', 'TIMED_OUT'],
} as const satisfies Record<string, readonly JobStatus[]>;

/**
 * ?status= accepts a status (FAILED), several separated by commas (FAILED,TIMED_OUT)
 * or a group (active, errors). It always becomes a list of statuses.
 */
const statusFilterSchema = z
  .string()
  .transform((raw, ctx) => {
    const statuses = raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .flatMap((part): readonly string[] =>
        Object.hasOwn(STATUS_GROUPS, part)
          ? STATUS_GROUPS[part as keyof typeof STATUS_GROUPS]
          : [part],
      );
    const unknown = statuses.find((status) => !Object.hasOwn(JobStatus, status));
    if (unknown) {
      ctx.addIssue({ code: 'custom', message: `Unknown status "${unknown}"` });
      return z.NEVER;
    }
    return statuses as JobStatus[];
  })
  .optional();

/** Text to search for: an empty box means no search. */
const searchSchema = z
  .string()
  .trim()
  .max(100, 'The search can have up to 100 characters')
  .transform((text) => text || undefined)
  .optional();

/** Filters shared by the job lists of clients and providers. */
const listFilters = {
  q: searchSchema,
  status: statusFilterSchema,
  kind: z.enum(JobKind).optional(),
  /** From this moment (included)... */
  from: z.coerce.date().optional(),
  /** ...until this moment (not included). The web sends the start of the day after the last one. */
  to: z.coerce.date().optional(),
  sort: z.enum(JOB_SORTS).default('newest'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
};

const fromBeforeTo = (query: { from?: Date; to?: Date }) =>
  !query.from || !query.to || query.from < query.to;
const fromBeforeToError = { message: '"from" must be before "to"', path: ['to'] };

/** Query string accepted by GET /api/jobs, e.g. ?q=matrix&status=errors&kind=CUDA&page=2 */
export const listJobsQuerySchema = z
  .object({ ...listFilters, limit: z.coerce.number().int().min(1).max(100).default(50) })
  .refine(fromBeforeTo, fromBeforeToError);

export type ListJobsQuery = z.infer<typeof listJobsQuerySchema>;

/** Query string accepted by GET /api/agents/jobs: the same filters plus the machine. */
export const executedJobsQuerySchema = z
  .object({
    ...listFilters,
    agent: z.string().trim().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine(fromBeforeTo, fromBeforeToError);

export type ExecutedJobsQuery = z.infer<typeof executedJobsQuerySchema>;

/** A time zone the server knows, e.g. "Atlantic/Canary". */
function isTimeZone(zone: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Query string of the dashboards, e.g. ?days=14&tz=Atlantic/Canary */
export const statsQuerySchema = z.object({
  /** How many days the daily charts show, ending today. */
  days: z.coerce.number().int().min(1).max(90).default(14),
  /** Time zone of the user, so that each job falls on the day it was for them. */
  tz: z.string().max(64).refine(isTimeZone, 'Unknown time zone').default('UTC'),
});

export type StatsQuery = z.infer<typeof statsQuerySchema>;

/** Body of POST /api/jobs/:id/commands (mini terminal), e.g. { "command": "./program 1000" } */
export const runCommandSchema = z.object({
  command: z
    .string()
    .trim()
    .min(1, 'Write a command')
    .max(
      JOB_LIMITS.commandMaxLength,
      `The command can have up to ${JOB_LIMITS.commandMaxLength} characters`,
    ),
});
