/**
 * Typed access to the backend's jobs API.
 * Mirrors what backend/src/services/jobs.service.ts returns.
 */

export type JobStatus =
  | 'PENDING'
  | 'COMPILING'
  | 'COMPILE_FAILED'
  | 'QUEUED'
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'TIMED_OUT';

/** States after which a job never changes again. */
export const FINAL_STATUSES: readonly JobStatus[] = [
  'COMPILE_FAILED',
  'COMPLETED',
  'FAILED',
  'TIMED_OUT',
];

/** A CUDA project compiled by the platform, or a Docker image provided by the client. */
export type JobKind = 'CUDA' | 'DOCKER';

export interface Job {
  id: string;
  kind?: JobKind;
  /** Docker jobs: image to run, given by name (null if it was uploaded as a .tar). */
  image?: string | null;
  /** Docker jobs: name of the uploaded .tar (null if the image was given by name). */
  imageArchiveName?: string | null;
  /**
   * Docker jobs: command run inside the container (null: the image's default one).
   * Mini terminal: command line run next to the program of another job (parentJobId).
   */
  command?: string | null;
  /** Mini terminal: the job whose compiled program this command runs. */
  parentJobId?: string | null;
  name: string;
  status: JobStatus;
  timeoutSeconds: number;
  compilerOutput: string | null;
  attempts: number;
  stdout: string | null;
  stderr: string | null;
  exitCode: number | null;
  durationMs: number | null;
  /** Provider machine that ran the job, and its GPU (null until it starts running). */
  agentName?: string | null;
  gpuName?: string | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** Files of the project (CUDA jobs). Old jobs of a single file have just one. */
  files?: ProjectFile[];
}

/** One file of a CUDA project, as sent to and returned by the API. */
export interface ProjectFile {
  /** Relative path inside the project, e.g. "src/kernels.cu". */
  path: string;
  content: string;
}

/** Lighter version of a job returned by the list endpoint (no code or outputs). */
export type JobSummary = Pick<
  Job,
  | 'id'
  | 'name'
  | 'kind'
  | 'status'
  | 'exitCode'
  | 'durationMs'
  | 'attempts'
  | 'agentName'
  | 'gpuName'
  | 'parentJobId'
  | 'createdAt'
  | 'startedAt'
  | 'finishedAt'
>;

/** Answer of GET /api/jobs: one page of the jobs that match the filters. */
export interface JobList {
  jobs: JobSummary[];
  /** Number of jobs in each status, over all jobs (without filters). */
  counts: Record<JobStatus, number>;
  /** Jobs that match the filters, in all the pages. */
  total: number;
  page: number;
  limit: number;
}

/** Figures of the dashboard of a client (GET /api/jobs/stats). Times in milliseconds. */
export interface ClientStats {
  totals: {
    jobs: number;
    completed: number;
    errors: number;
    inProgress: number;
    /** GPU time used, adding up every job. */
    gpuMs: number;
    avgDurationMs: number | null;
    /** % of the jobs that ended well, of those that have ended (null if none yet). */
    successRate: number | null;
  };
  byKind: Record<JobKind, number>;
  /** Machines that ran the jobs, the most used first. */
  machines: { agentName: string; jobs: number; gpuMs: number }[];
  /** Jobs sent each day ("2026-12-14"), oldest first. */
  byDay: { date: string; completed: number; errors: number; other: number; gpuMs: number }[];
}

/** Every status, in the order a job goes through them. */
export const JOB_STATUSES: readonly JobStatus[] = [
  'PENDING',
  'COMPILING',
  'COMPILE_FAILED',
  'QUEUED',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'TIMED_OUT',
];

/**
 * A new CUDA job: either a single file (sourceCode) or a project of several files.
 * A project of one file is sent as sourceCode, as the API always accepted.
 */
export interface NewJob {
  name: string;
  timeoutSeconds: number;
  sourceCode?: string;
  files?: ProjectFile[];
}

/** A Docker job from an image published in a registry (Docker Hub, GHCR...). */
export interface NewDockerJob {
  name: string;
  timeoutSeconds: number;
  image: string;
  command?: string;
}

/** A Docker job from a .tar created with "docker save". */
export interface NewDockerArchiveJob {
  name: string;
  timeoutSeconds: number;
  command?: string;
  archive: File;
}

/** An error answered by the API, with the per-field details of validation errors. */
export class ApiError extends Error {
  readonly status: number;
  readonly details: { field: string; message: string }[];

  constructor(message: string, status: number, details: { field: string; message: string }[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

/** Turns an error of the API into text for the user, listing the invalid fields if any. */
export function describeError(err: unknown): string {
  const details = err instanceof ApiError && err.details.length > 0 ? err.details : null;
  return details
    ? details.map((d) => `${d.field}: ${d.message}`).join('\n')
    : (err as Error).message;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      body?.error ?? `Request failed (${response.status})`,
      response.status,
      body?.details,
    );
  }
  return body as T;
}

/** What the backend answers when a job is created. */
export type CreatedJob = Pick<Job, 'id' | 'status' | 'createdAt'>;

export function createJob(job: NewJob) {
  return request<CreatedJob>('/api/jobs', {
    method: 'POST',
    body: JSON.stringify(job),
  });
}

/**
 * Mini terminal: runs a command line (e.g. "./program 1000") next to the compiled
 * program of a job. The command is a new job, which goes straight to the queue.
 */
export function runCommand(jobId: string, command: string) {
  return request<CreatedJob>(`/api/jobs/${jobId}/commands`, {
    method: 'POST',
    body: JSON.stringify({ command }),
  });
}

/** A CUDA job whose program has already run: commands can be run on it. */
export function hasProgram(job: Pick<Job, 'kind' | 'status'>) {
  return (
    job.kind !== 'DOCKER' &&
    (job.status === 'COMPLETED' || job.status === 'FAILED' || job.status === 'TIMED_OUT')
  );
}

/** The figures of the user's dashboard, with the days of the charts in their time zone. */
export function getJobStats(days: number, timeZone: string) {
  const query = new URLSearchParams({ days: String(days), tz: timeZone });
  return request<ClientStats>(`/api/jobs/stats?${query}`);
}

export function getJob(id: string) {
  return request<Job>(`/api/jobs/${id}`);
}

export function createDockerJob(job: NewDockerJob) {
  return request<CreatedJob>('/api/jobs', {
    method: 'POST',
    body: JSON.stringify({ kind: 'DOCKER', ...job }),
  });
}

/**
 * Uploads the .tar of an image as multipart/form-data.
 * It uses XMLHttpRequest instead of fetch because fetch cannot report upload progress.
 * onProgress receives a number between 0 and 1.
 */
export function uploadDockerArchive(
  job: NewDockerArchiveJob,
  onProgress: (fraction: number) => void,
): Promise<CreatedJob> {
  const form = new FormData();
  form.append('name', job.name);
  form.append('timeoutSeconds', String(job.timeoutSeconds));
  if (job.command) form.append('command', job.command);
  // The file goes last, so the server already has the other fields when it starts receiving it
  form.append('archive', job.archive);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/jobs/docker-archive');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      const body = xhr.response;
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else {
        reject(
          new ApiError(body?.error ?? `Upload failed (${xhr.status})`, xhr.status, body?.details),
        );
      }
    };
    xhr.onerror = () => reject(new ApiError('Upload failed: no connection to the server', 0));
    xhr.send(form);
  });
}
