import { describe, expect, it } from 'vitest';
import { loginSchema, registerSchema } from '../../src/schemas/auth.schema.js';
import {
  cleanProjectPath,
  createJobSchema,
  dockerArchiveJobSchema,
  executedJobsQuerySchema,
  JOB_LIMITS,
  listJobsQuerySchema,
  statsQuerySchema,
} from '../../src/schemas/jobs.schema.js';

describe('createJobSchema', () => {
  const job = { name: 'Vector addition', sourceCode: 'int main() {}' };

  it('accepts a job and trims its name; without "kind" it is a CUDA job', () => {
    expect(createJobSchema.parse({ ...job, name: '  Vector addition  ' })).toEqual({
      ...job,
      kind: 'CUDA',
    });
  });

  it('makes the time limit optional, but between 1 and 300 seconds', () => {
    expect(createJobSchema.safeParse({ ...job, timeoutSeconds: 300 }).success).toBe(true);
    expect(createJobSchema.safeParse({ ...job, timeoutSeconds: 0 }).success).toBe(false);
    expect(createJobSchema.safeParse({ ...job, timeoutSeconds: 301 }).success).toBe(false);
    expect(createJobSchema.safeParse({ ...job, timeoutSeconds: 1.5 }).success).toBe(false);
  });

  it('rejects an empty name or code, and code that is too long', () => {
    expect(createJobSchema.safeParse({ ...job, name: '   ' }).success).toBe(false);
    expect(createJobSchema.safeParse({ ...job, sourceCode: '' }).success).toBe(false);
    const huge = 'x'.repeat(JOB_LIMITS.sourceCodeMaxLength + 1);
    expect(createJobSchema.safeParse({ ...job, sourceCode: huge }).success).toBe(false);
  });
});

describe('listJobsQuerySchema', () => {
  it('returns 50 jobs by default and turns ?limit= into a number', () => {
    expect(listJobsQuerySchema.parse({})).toEqual({ limit: 50, page: 1, sort: 'newest' });
    expect(listJobsQuerySchema.parse({ limit: '20', status: 'RUNNING' })).toMatchObject({
      limit: 20,
      status: ['RUNNING'],
    });
  });

  it('rejects limits outside 1-100 and unknown statuses', () => {
    expect(listJobsQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
    expect(listJobsQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(listJobsQuerySchema.safeParse({ status: 'EXPLODED' }).success).toBe(false);
  });
});

describe('registerSchema', () => {
  const account = {
    name: 'Ana',
    email: 'ana@gpugrid.dev',
    password: 'password123',
    role: 'CLIENT',
  };

  it('stores emails trimmed and in lower case, so they are unique', () => {
    expect(registerSchema.parse({ ...account, email: '  Ana@GPUGrid.dev ' }).email).toBe(
      'ana@gpugrid.dev',
    );
  });

  it('only lets people sign up as clients or providers, never as administrators', () => {
    expect(registerSchema.safeParse({ ...account, role: 'PROVIDER' }).success).toBe(true);
    expect(registerSchema.safeParse({ ...account, role: 'ADMIN' }).success).toBe(false);
  });

  it('asks for at least 8 characters of password', () => {
    const result = registerSchema.safeParse({ ...account, password: 'short' });
    expect(result.error?.issues[0].message).toBe('Use at least 8 characters');
  });
});

describe('loginSchema', () => {
  it('needs a valid email and a password', () => {
    expect(loginSchema.safeParse({ email: 'ana@gpugrid.dev', password: 'x' }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'ana', password: 'x' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'ana@gpugrid.dev', password: '' }).success).toBe(false);
  });
});

describe('cleanProjectPath', () => {
  it('accepts relative paths to source files and cleans Windows separators', () => {
    expect(cleanProjectPath('main.cu')).toBe('main.cu');
    expect(cleanProjectPath('src\\kernels.cu')).toBe('src/kernels.cu');
    expect(cleanProjectPath('include/my_utils-v2.cuh')).toBe('include/my_utils-v2.cuh');
  });

  it('rejects anything that could be written outside the project or is not source code', () => {
    for (const bad of [
      '../x.cu',
      '/abs.cu',
      'a//b.cu',
      './x.cu',
      '.hidden.cu',
      'x.exe',
      'a b.cu',
      'program/x.cu',
      '',
    ]) {
      expect(cleanProjectPath(bad), bad).toBeNull();
    }
  });
});

describe('Docker jobs', () => {
  const docker = { kind: 'DOCKER', name: 'Docker job' };

  it('accepts image references of Docker Hub and other registries', () => {
    for (const image of [
      'ubuntu',
      'nvidia/cuda:13.0.1-base-ubuntu24.04',
      'ghcr.io/luisedumh/gpu-grid-demo:latest',
      'localhost:5000/team/app_v2',
      `ubuntu@sha256:${'a'.repeat(64)}`,
    ]) {
      expect(createJobSchema.safeParse({ ...docker, image }).success, image).toBe(true);
    }
  });

  it('rejects image references that are not valid or could be taken as docker options', () => {
    for (const image of [
      '',
      '-v /:/host',
      '--privileged',
      'Ubuntu',
      'ubuntu latest',
      'a;rm -rf /',
      'a/',
    ]) {
      expect(createJobSchema.safeParse({ ...docker, image }).success, image).toBe(false);
    }
  });

  it('treats an empty command as "the default command of the image"', () => {
    const parsed = createJobSchema.parse({ ...docker, image: 'ubuntu', command: '   ' });
    expect(parsed).toEqual({ ...docker, image: 'ubuntu', command: undefined });
  });

  it('reads the fields of the upload form, which arrive as text', () => {
    expect(dockerArchiveJobSchema.parse({ name: ' Mine ', timeoutSeconds: '30' })).toEqual({
      name: 'Mine',
      timeoutSeconds: 30,
      command: undefined,
    });
    expect(dockerArchiveJobSchema.safeParse({ name: 'x', timeoutSeconds: 'abc' }).success).toBe(
      false,
    );
    expect(dockerArchiveJobSchema.safeParse({ name: 'x', timeoutSeconds: '0' }).success).toBe(
      false,
    );
  });

  it('rejects unknown kinds of job', () => {
    expect(createJobSchema.safeParse({ ...docker, kind: 'VM', image: 'ubuntu' }).success).toBe(
      false,
    );
  });
});

describe('filters of the job lists', () => {
  it('accepts several statuses separated by commas, and the groups active and errors', () => {
    expect(listJobsQuerySchema.parse({ status: 'FAILED, TIMED_OUT' }).status).toEqual([
      'FAILED',
      'TIMED_OUT',
    ]);
    expect(listJobsQuerySchema.parse({ status: 'errors' }).status).toEqual([
      'COMPILE_FAILED',
      'FAILED',
      'TIMED_OUT',
    ]);
    expect(listJobsQuerySchema.parse({ status: 'active,COMPLETED' }).status).toEqual([
      'PENDING',
      'COMPILING',
      'QUEUED',
      'RUNNING',
      'COMPLETED',
    ]);
  });

  it('says which status is unknown, also for names of the language like "constructor"', () => {
    for (const status of ['EXPLODED', 'constructor', 'COMPLETED,toString']) {
      const result = listJobsQuerySchema.safeParse({ status });
      expect(result.success, status).toBe(false);
      expect(result.error?.issues[0].path).toEqual(['status']);
    }
  });

  it('treats an empty search as no search, and limits its length', () => {
    expect(listJobsQuerySchema.parse({ q: '   ' }).q).toBeUndefined();
    expect(listJobsQuerySchema.parse({ q: ' matrix ' }).q).toBe('matrix');
    expect(listJobsQuerySchema.safeParse({ q: 'x'.repeat(101) }).success).toBe(false);
  });

  it('reads the dates and requires "from" to be before "to"', () => {
    const query = listJobsQuerySchema.parse({ from: '2026-12-01T00:00:00Z', to: '2026-12-02' });
    expect(query.from).toEqual(new Date('2026-12-01T00:00:00Z'));
    expect(listJobsQuerySchema.safeParse({ from: 'yesterday' }).success).toBe(false);
    const reversed = listJobsQuerySchema.safeParse({ from: '2026-12-02', to: '2026-12-01' });
    expect(reversed.error?.issues[0].path).toEqual(['to']);
  });

  it('only accepts the known orders and pages from 1', () => {
    expect(listJobsQuerySchema.parse({ sort: 'longest', page: '3' })).toMatchObject({
      sort: 'longest',
      page: 3,
    });
    expect(listJobsQuerySchema.safeParse({ sort: 'random' }).success).toBe(false);
    expect(listJobsQuerySchema.safeParse({ page: '0' }).success).toBe(false);
  });

  it('lets providers filter by machine, 20 jobs per page by default', () => {
    expect(executedJobsQuerySchema.parse({ agent: ' lab-pc ' })).toMatchObject({
      agent: 'lab-pc',
      limit: 20,
    });
  });
});

describe('statsQuerySchema', () => {
  it('shows 14 days in UTC by default', () => {
    expect(statsQuerySchema.parse({})).toEqual({ days: 14, tz: 'UTC' });
  });

  it('accepts real time zones and between 1 and 90 days', () => {
    expect(statsQuerySchema.parse({ days: '30', tz: 'Atlantic/Canary' })).toEqual({
      days: 30,
      tz: 'Atlantic/Canary',
    });
    expect(statsQuerySchema.safeParse({ tz: 'Mars/Olympus' }).success).toBe(false);
    expect(statsQuerySchema.safeParse({ days: '0' }).success).toBe(false);
    expect(statsQuerySchema.safeParse({ days: '91' }).success).toBe(false);
  });
});
