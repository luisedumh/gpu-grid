import type { SessionUser } from '../auth/session.js';
import { prisma } from '../lib/prisma.js';
import { HttpError, NotFoundError } from '../lib/http-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { JobStatus } from '../generated/prisma/enums.js';
import {
  JOB_LIMITS,
  type CreateJobInput,
  type DockerArchiveJobInput,
  type ExecutedJobsQuery,
  type JobSort,
  type ListJobsQuery,
  type ProjectFile,
} from '../schemas/jobs.schema.js';

/**
 * Fields of a job that clients are allowed to see.
 * Internal details (where the binary or the uploaded image are stored) stay private.
 */
const publicJobFields = {
  id: true,
  name: true,
  kind: true,
  image: true,
  imageArchiveName: true,
  command: true,
  parentJobId: true,
  status: true,
  timeoutSeconds: true,
  compilerOutput: true,
  attempts: true,
  stdout: true,
  stderr: true,
  exitCode: true,
  durationMs: true,
  agentName: true,
  gpuName: true,
  createdAt: true,
  updatedAt: true,
  startedAt: true,
  finishedAt: true,
} as const;

/** Lighter view used in lists: no code or outputs, which can be large. */
const jobSummaryFields = {
  id: true,
  name: true,
  kind: true,
  status: true,
  exitCode: true,
  durationMs: true,
  attempts: true,
  agentName: true,
  gpuName: true,
  parentJobId: true,
  createdAt: true,
  startedAt: true,
  finishedAt: true,
} as const;

/** Jobs a user may see: administrators see every job, everyone else only their own. */
export function visibleTo(viewer: SessionUser) {
  return viewer.role === 'ADMIN' ? {} : { clientId: viewer.id };
}

/**
 * The files of a job: those of its project, or its single file as main.cu.
 * Projects also keep their main file in sourceCode, for the views that show a single file.
 */
export function jobFiles(job: { sourceCode: string; files: unknown }): ProjectFile[] {
  return (job.files as ProjectFile[] | null) ?? [{ path: 'main.cu', content: job.sourceCode }];
}

/** The file shown as "the code" of a project: main.cu if there is one, otherwise the first .cu. */
function mainFile(files: ProjectFile[]) {
  return (
    files.find((f) => f.path.split('/').pop() === 'main.cu') ??
    files.find((f) => f.path.endsWith('.cu')) ??
    files[0]
  );
}

const createdJobFields = { id: true, status: true, createdAt: true } as const;

/**
 * Stores a new job of the given client.
 * CUDA jobs start as PENDING, waiting to be compiled. Docker jobs have nothing
 * to compile, so they go straight to QUEUED, waiting for a free GPU.
 */
export async function createJob(input: CreateJobInput, clientId: string) {
  if (input.kind === 'DOCKER') {
    const { image, command, ...rest } = input;
    return prisma.job.create({
      data: { ...rest, clientId, sourceCode: '', status: 'QUEUED', image, command },
      select: createdJobFields,
    });
  }

  const { sourceCode, files, ...rest } = input;
  return prisma.job.create({
    data: {
      ...rest,
      clientId,
      sourceCode: sourceCode ?? mainFile(files!).content,
      ...(files ? { files } : {}),
    },
    select: createdJobFields,
  });
}

/**
 * Mini terminal: a new job that runs a command line next to the compiled program of
 * another job (e.g. "./program 1000"). It is QUEUED at once, since it is already compiled,
 * and runs like any other job: in a new container, with the same isolation and limits.
 */
export async function runCommand(parentId: string, command: string, viewer: SessionUser) {
  const parent = await prisma.job.findFirst({
    where: { id: parentId, ...visibleTo(viewer) },
    select: { name: true, kind: true, binaryPath: true, timeoutSeconds: true },
  });
  if (!parent) throw new NotFoundError(`Job ${parentId} not found`);
  if (parent.kind !== 'CUDA' || !parent.binaryPath) {
    throw new HttpError(409, 'This job has no compiled program to run commands on');
  }

  return prisma.job.create({
    data: {
      name: `${parent.name} $ ${command}`.slice(0, JOB_LIMITS.nameMaxLength),
      kind: 'CUDA',
      clientId: viewer.id,
      sourceCode: '',
      status: 'QUEUED',
      // The program is not copied: the command job downloads the one of its parent
      binaryPath: parent.binaryPath,
      command,
      parentJobId: parentId,
      timeoutSeconds: parent.timeoutSeconds,
    },
    select: createdJobFields,
  });
}

/** Stores a Docker job whose image was uploaded as a .tar (already saved at archivePath). */
export async function createArchiveJob(
  input: DockerArchiveJobInput,
  archive: { path: string; originalName: string },
  clientId: string,
) {
  return prisma.job.create({
    data: {
      ...input,
      kind: 'DOCKER',
      clientId,
      sourceCode: '',
      status: 'QUEUED',
      archivePath: archive.path,
      imageArchiveName: archive.originalName,
    },
    select: createdJobFields,
  });
}

/**
 * Returns the public view of a job, or throws NotFoundError.
 * Someone else's job is also "not found": we do not even reveal that it exists.
 */
export async function getJob(id: string, viewer: SessionUser) {
  const job = await prisma.job.findFirst({
    where: { id, ...visibleTo(viewer) },
    select: { ...publicJobFields, sourceCode: true, files: true },
  });
  if (!job) throw new NotFoundError(`Job ${id} not found`);
  // The code is returned as the list of files of the project, also for single-file jobs.
  // Docker jobs have no code.
  const { sourceCode, files, ...rest } = job;
  // Commands of the mini terminal have no code of their own either: they run the program of another job.
  const hasCode = job.kind === 'CUDA' && !job.parentJobId;
  return { ...rest, files: hasCode ? jobFiles({ sourceCode, files }) : [] };
}

/** Filters shared by the lists of clients and providers. */
type ListFilters = Pick<ListJobsQuery, 'q' | 'status' | 'kind' | 'from' | 'to'>;

/**
 * Conditions of the filters of a list. The search looks in the name of the job, the start
 * of its id (the 8 characters shown in the lists) and the machine that ran it.
 * The dates apply to `dateField`: when the job was sent (clients) or started (providers).
 */
function filtersWhere(
  { q, status, kind, from, to }: ListFilters,
  dateField: 'createdAt' | 'startedAt',
): Prisma.JobWhereInput {
  const where: Prisma.JobWhereInput = {};
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { id: { startsWith: q.toLowerCase() } },
      { agentName: { contains: q, mode: 'insensitive' } },
    ];
  }
  if (status?.length) where.status = { in: status };
  if (kind) where.kind = kind;
  if (from || to) where[dateField] = { gte: from, lt: to };
  return where;
}

/** Order of each sort option. Jobs without a duration (not run yet) always go last. */
function orderBy(
  sort: JobSort,
  dateField: 'createdAt' | 'startedAt',
): Prisma.JobOrderByWithRelationInput[] {
  switch (sort) {
    case 'oldest':
      return [{ [dateField]: 'asc' }];
    case 'longest':
      return [{ durationMs: { sort: 'desc', nulls: 'last' } }, { [dateField]: 'desc' }];
    case 'shortest':
      return [{ durationMs: { sort: 'asc', nulls: 'last' } }, { [dateField]: 'desc' }];
    case 'name':
      return [{ name: 'asc' }, { [dateField]: 'desc' }];
    default:
      return [{ [dateField]: 'desc' }];
  }
}

/** Every status, starting at 0, so that statuses without jobs also appear. */
export function emptyCounts() {
  return Object.fromEntries(Object.values(JobStatus).map((s) => [s, 0])) as Record<
    JobStatus,
    number
  >;
}

/**
 * One page of the viewer's jobs that match the filters, how many match in total, and
 * how many jobs there are in each status (over all the viewer's jobs, without filters).
 */
export async function listJobs(query: ListJobsQuery, viewer: SessionUser) {
  const { sort, page, limit } = query;
  const visible = visibleTo(viewer);
  const where = { ...visible, ...filtersWhere(query, 'createdAt') };
  const [jobs, total, groups] = await Promise.all([
    prisma.job.findMany({
      where,
      orderBy: orderBy(sort, 'createdAt'),
      skip: (page - 1) * limit,
      take: limit,
      select: jobSummaryFields,
    }),
    prisma.job.count({ where }),
    prisma.job.groupBy({ by: ['status'], where: visible, _count: { _all: true } }),
  ]);

  const counts = emptyCounts();
  for (const group of groups) counts[group.status] = group._count._all;

  return { jobs, counts, total, page, limit };
}

/**
 * Jobs that have run on the provider machines, the most recent first (Providers page),
 * with the same filters as My jobs plus the machine. Only what the providers need:
 * not the code, the output or who sent them.
 */
export async function listExecutedJobs(query: ExecutedJobsQuery) {
  const { agent, sort, page, limit } = query;
  const where: Prisma.JobWhereInput = {
    ...filtersWhere(query, 'startedAt'),
    // Only jobs that a machine has taken; a given machine if asked
    agentName: agent ?? { not: null },
  };
  const [jobs, total] = await Promise.all([
    prisma.job.findMany({
      where,
      orderBy: orderBy(sort, 'startedAt'),
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        name: true,
        kind: true,
        status: true,
        agentName: true,
        gpuName: true,
        durationMs: true,
        startedAt: true,
        finishedAt: true,
      },
    }),
    prisma.job.count({ where }),
  ]);
  return { jobs, total, page, limit };
}
