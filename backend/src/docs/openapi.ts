import { z } from 'zod';
import { loginSchema, registerSchema } from '../schemas/auth.schema.js';
import {
  dockerArchiveJobSchema,
  executedJobsQuerySchema,
  JOB_LIMITS,
  jobBodySchemas,
  listJobsQuerySchema,
  runCommandSchema,
  statsQuerySchema,
} from '../schemas/jobs.schema.js';

/**
 * OpenAPI 3.1 description of the GPU Grid REST API (SCRUM-54), shown with Swagger UI
 * at /api/docs. The request bodies are generated from the same Zod schemas that
 * validate them, so the documented limits can never drift from the real ones.
 */

/** JSON Schema of the input accepted by a Zod schema. */
function bodyOf(schema: z.ZodType, change?: (json: Record<string, unknown>) => void) {
  const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<
    string,
    unknown
  >;
  delete json.$schema;
  change?.(json);
  return json;
}

/** What each query parameter of the lists and dashboards means. */
const QUERY_HELP: Record<string, string> = {
  q: 'Search in the name of the job, the start of its id and the machine that ran it',
  status:
    'A status, several separated by commas (`FAILED,TIMED_OUT`), or a group: `active` (pending, compiling, queued or running) or `errors` (compile failed, failed or timed out)',
  kind: 'Only CUDA or only Docker jobs',
  from: 'From this moment (included), e.g. `2026-12-01T00:00:00Z`',
  to: 'Until this moment (not included)',
  sort: 'Order of the list',
  page: 'Page of the list, starting at 1',
  limit: 'Jobs per page',
  agent: 'Only the jobs of this machine',
  days: 'Days of the daily charts, ending today',
  tz: 'Time zone of the user (IANA, e.g. `Europe/Madrid`), so that each job falls on its day',
};

/** The query parameters of a route, generated from the Zod schema that validates them. */
function queryOf(schema: z.ZodType) {
  const { properties } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as {
    properties: Record<string, Record<string, unknown>>;
  };
  return Object.entries(properties).map(([name, property]) => ({
    name,
    in: 'query',
    // Dates are read with new Date(), which JSON Schema cannot express
    schema: Object.keys(property).length ? property : { type: 'string', format: 'date-time' },
    description: QUERY_HELP[name],
  }));
}

const json = (schema: object) => ({ 'application/json': { schema } });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const error = (description: string) => ({ description, content: json(ref('Error')) });

/** Answers that most routes can give. */
const errors = {
  400: error('Invalid request: `details` says which field is wrong and why'),
  401: error('No session: log in first'),
  403: error('The role of the user cannot do this'),
  404: error('Not found (or not yours)'),
};

const jobId = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', format: 'uuid' },
  description: 'Id of the job',
};

/** Fields of a paged list. */
const pageFields = {
  total: { type: 'integer', description: 'Jobs that match the filters, in all the pages' },
  page: { type: 'integer' },
  limit: { type: 'integer' },
};

const STATUSES = [
  'PENDING',
  'COMPILING',
  'COMPILE_FAILED',
  'QUEUED',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'TIMED_OUT',
];

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'GPU Grid API',
    version: '1.0.0',
    description: [
      'REST API of GPU Grid, a platform that runs CUDA programs and Docker images on the GPUs of other people.',
      '',
      '**Session.** `POST /api/auth/login` (or `register`) sets the `gpugrid_session` cookie, which the browser then sends with every request. In this page, log in with *Try it out* and the other routes will use the session.',
      '',
      '**Life of a job.** `PENDING` → `COMPILING` → `QUEUED` → `RUNNING` → `COMPLETED`, `FAILED` or `TIMED_OUT`. If nvcc finds errors it ends in `COMPILE_FAILED`. Docker jobs and terminal commands start in `QUEUED`.',
      '',
      '**Real time.** Besides this API, the browser is told of every change through Socket.IO (`/socket.io/`): `job:updated` with `{ id, status, updatedAt }` and, for providers and administrators, `agents:updated`. Provider agents connect by WebSocket to `/ws/agent` with their token.',
    ].join('\n'),
  },
  servers: [{ url: '/' }],
  tags: [
    { name: 'Session', description: 'Accounts and session cookie' },
    { name: 'Jobs', description: 'Send CUDA programs and Docker images, and follow them' },
    { name: 'Providers', description: 'Machines that offer their GPUs (providers and admins)' },
    { name: 'Agent', description: 'Used by the provider agents, with their token' },
    { name: 'Health', description: 'Is the backend alive?' },
  ],
  components: {
    securitySchemes: {
      session: { type: 'apiKey', in: 'cookie', name: 'gpugrid_session' },
      agentToken: { type: 'http', scheme: 'bearer', description: 'AGENT_TOKEN of the server' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          details: {
            type: 'array',
            items: {
              type: 'object',
              properties: { field: { type: 'string' }, message: { type: 'string' } },
            },
          },
        },
        required: ['error'],
        example: {
          error: 'Invalid request',
          details: [
            { field: 'name', message: 'Too small: expected string to have >=1 characters' },
          ],
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          role: { type: 'string', enum: ['CLIENT', 'PROVIDER', 'ADMIN'] },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      RegisterBody: bodyOf(registerSchema, (schema) => {
        schema.example = {
          name: 'Ana López',
          email: 'ana@example.com',
          password: 'a-long-password',
          role: 'CLIENT',
        };
      }),
      LoginBody: bodyOf(loginSchema, (schema) => {
        schema.example = { email: 'ana@example.com', password: 'a-long-password' };
      }),
      CudaJobBody: bodyOf(jobBodySchemas.cuda, (schema) => {
        // "kind" may be left out: a job without it is a CUDA job
        schema.required = (schema.required as string[]).filter((field) => field !== 'kind');
        schema.description =
          'A CUDA program: one file in `sourceCode`, or a project in `files` (every .cu file is compiled together; at least one .cu, paths like `src/kernels.cu`). Send one or the other, not both.';
        schema.example = {
          kind: 'CUDA',
          name: 'Vector addition',
          sourceCode: '#include <cstdio>\nint main() { printf("Hello from the GPU grid\\n"); }',
          timeoutSeconds: 60,
        };
      }),
      DockerJobBody: bodyOf(jobBodySchemas.docker, (schema) => {
        schema.description =
          'A Docker image published in a registry. Without `command`, the default command of the image runs.';
        schema.example = {
          kind: 'DOCKER',
          name: 'GPU info',
          image: 'nvidia/cuda:13.0.1-base-ubuntu24.04',
          command: 'nvidia-smi',
        };
      }),
      DockerArchiveBody: bodyOf(dockerArchiveJobSchema, (schema) => {
        const properties = schema.properties as Record<string, object>;
        properties.timeoutSeconds = {
          type: 'integer',
          minimum: JOB_LIMITS.timeoutSecondsMin,
          maximum: JOB_LIMITS.timeoutSecondsMax,
        };
        properties.archive = {
          type: 'string',
          format: 'binary',
          description: `The image saved with \`docker save -o image.tar\` (.tar, .tar.gz or .tgz, up to ${JOB_LIMITS.archiveMaxBytes / 1024 ** 3} GB)`,
        };
        schema.required = [...(schema.required as string[]), 'archive'];
      }),
      CommandBody: bodyOf(runCommandSchema, (schema) => {
        schema.example = { command: './program 1000' };
      }),
      CreatedJob: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          status: { type: 'string', enum: STATUSES },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      Job: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          kind: { type: 'string', enum: ['CUDA', 'DOCKER'] },
          status: { type: 'string', enum: STATUSES },
          timeoutSeconds: { type: 'integer' },
          image: { type: ['string', 'null'], description: 'Docker: image by name' },
          imageArchiveName: { type: ['string', 'null'], description: 'Docker: uploaded .tar' },
          command: {
            type: ['string', 'null'],
            description: 'Docker: command in the container. Terminal: command line run',
          },
          parentJobId: {
            type: ['string', 'null'],
            description: 'Terminal: the job whose program the command ran',
          },
          files: {
            type: 'array',
            items: {
              type: 'object',
              properties: { path: { type: 'string' }, content: { type: 'string' } },
            },
          },
          compilerOutput: { type: ['string', 'null'], description: 'Messages of nvcc' },
          stdout: { type: ['string', 'null'] },
          stderr: { type: ['string', 'null'] },
          exitCode: { type: ['integer', 'null'] },
          durationMs: { type: ['integer', 'null'] },
          attempts: { type: 'integer', description: 'Machines that have tried it (up to 3)' },
          agentName: { type: ['string', 'null'], description: 'Machine that ran it' },
          gpuName: { type: ['string', 'null'], description: 'GPU of that machine' },
          createdAt: { type: 'string', format: 'date-time' },
          startedAt: { type: ['string', 'null'], format: 'date-time' },
          finishedAt: { type: ['string', 'null'], format: 'date-time' },
        },
      },
      JobList: {
        type: 'object',
        properties: {
          jobs: { type: 'array', items: ref('Job') },
          counts: {
            type: 'object',
            description: 'How many jobs of the user there are in each status (without filters)',
            additionalProperties: { type: 'integer' },
          },
          ...pageFields,
        },
      },
      ExecutedJobList: {
        type: 'object',
        properties: { jobs: { type: 'array', items: ref('ExecutedJob') }, ...pageFields },
      },
      ClientStats: {
        type: 'object',
        description:
          'Dashboard of the user. Times in milliseconds; successRate in %, over the jobs that have ended',
        properties: {
          totals: {
            type: 'object',
            properties: {
              jobs: { type: 'integer' },
              completed: { type: 'integer' },
              errors: { type: 'integer' },
              inProgress: { type: 'integer' },
              gpuMs: { type: 'integer', description: 'GPU time used, adding up every job' },
              avgDurationMs: { type: ['integer', 'null'] },
              successRate: { type: ['number', 'null'] },
            },
          },
          byKind: {
            type: 'object',
            properties: { CUDA: { type: 'integer' }, DOCKER: { type: 'integer' } },
          },
          machines: {
            type: 'array',
            description: 'Machines that ran the jobs of the user, the most used first',
            items: {
              type: 'object',
              properties: {
                agentName: { type: 'string' },
                jobs: { type: 'integer' },
                gpuMs: { type: 'integer' },
              },
            },
          },
          byDay: {
            type: 'array',
            description: 'Jobs sent each day, by how they ended',
            items: {
              type: 'object',
              properties: {
                date: { type: 'string', format: 'date' },
                completed: { type: 'integer' },
                errors: { type: 'integer' },
                other: { type: 'integer', description: 'Still in progress' },
                gpuMs: { type: 'integer' },
              },
            },
          },
        },
      },
      ProviderStats: {
        type: 'object',
        description: 'Accumulated use of the GPUs of the machines. Times in milliseconds',
        properties: {
          totals: {
            type: 'object',
            properties: {
              jobs: { type: 'integer', description: 'Jobs that ran on the machines' },
              completed: { type: 'integer' },
              errors: { type: 'integer' },
              running: { type: 'integer' },
              gpuMs: { type: 'integer', description: 'GPU time given, adding up every job' },
              avgDurationMs: { type: ['integer', 'null'] },
              successRate: { type: ['number', 'null'] },
            },
          },
          gpus: {
            type: 'array',
            description: 'One row per GPU of each machine, the most used first',
            items: {
              type: 'object',
              properties: {
                agentName: { type: 'string' },
                gpuName: { type: ['string', 'null'] },
                jobs: { type: 'integer' },
                completed: { type: 'integer' },
                errors: { type: 'integer' },
                gpuMs: { type: 'integer' },
                lastJobAt: { type: ['string', 'null'], format: 'date-time' },
              },
            },
          },
          byDay: {
            type: 'array',
            description: 'Jobs started and GPU time each day',
            items: {
              type: 'object',
              properties: {
                date: { type: 'string', format: 'date' },
                jobs: { type: 'integer' },
                gpuMs: { type: 'integer' },
              },
            },
          },
        },
      },
      Agent: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          gpus: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                memoryMb: { type: 'integer' },
                computeCapability: { type: 'string' },
              },
            },
          },
          busy: { type: 'boolean', description: 'Running a job right now' },
          connectedAt: { type: 'string', format: 'date-time' },
          jobsDone: { type: 'integer', description: 'Jobs finished since it connected' },
        },
      },
      ExecutedJob: {
        type: 'object',
        description: 'A job that ran on a machine: no code, output or owner',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          kind: { type: 'string', enum: ['CUDA', 'DOCKER'] },
          status: { type: 'string', enum: STATUSES },
          agentName: { type: 'string' },
          gpuName: { type: ['string', 'null'] },
          durationMs: { type: ['integer', 'null'] },
          startedAt: { type: 'string', format: 'date-time' },
          finishedAt: { type: ['string', 'null'], format: 'date-time' },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Is the backend alive?',
        operationId: 'getHealth',
        security: [],
        responses: {
          200: { description: 'Yes', content: json({ example: { status: 'ok' } }) },
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Session'],
        summary: 'Create an account (client or provider) and start a session',
        operationId: 'register',
        security: [],
        requestBody: { required: true, content: json(ref('RegisterBody')) },
        responses: {
          201: {
            description: 'Account created; the session cookie is set',
            content: json(ref('User')),
          },
          400: errors[400],
          409: error('There is already an account with that email'),
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Session'],
        summary: 'Log in',
        operationId: 'login',
        security: [],
        requestBody: { required: true, content: json(ref('LoginBody')) },
        responses: {
          200: { description: 'The session cookie is set', content: json(ref('User')) },
          400: errors[400],
          401: error('Wrong email or password'),
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Session'],
        summary: 'Log out (deletes the session cookie)',
        operationId: 'logout',
        security: [],
        responses: { 204: { description: 'Session closed' } },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Session'],
        summary: 'Who is logged in',
        operationId: 'getCurrentUser',
        security: [{ session: [] }],
        responses: {
          200: { description: 'The user', content: json(ref('User')) },
          401: errors[401],
        },
      },
    },
    '/api/jobs': {
      get: {
        tags: ['Jobs'],
        summary:
          'Jobs of the user, with search, filters, order and pages (all jobs for administrators)',
        operationId: 'listJobs',
        security: [{ session: [] }],
        parameters: queryOf(listJobsQuerySchema),
        responses: {
          200: {
            description: 'The jobs and how many there are of each status',
            content: json(ref('JobList')),
          },
          400: errors[400],
          401: errors[401],
        },
      },
      post: {
        tags: ['Jobs'],
        summary: 'Send a CUDA program (it is compiled, then run) or a published Docker image',
        operationId: 'createJob',
        security: [{ session: [] }],
        requestBody: {
          required: true,
          content: json({ oneOf: [ref('CudaJobBody'), ref('DockerJobBody')] }),
        },
        responses: {
          201: {
            description: 'Job created (CUDA: PENDING; Docker: QUEUED)',
            content: json(ref('CreatedJob')),
          },
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      },
    },
    '/api/jobs/stats': {
      get: {
        tags: ['Jobs'],
        summary: 'Dashboard of the user: totals, GPU time used and jobs per day',
        operationId: 'getJobStats',
        security: [{ session: [] }],
        parameters: queryOf(statsQuerySchema),
        responses: {
          200: { description: 'The figures', content: json(ref('ClientStats')) },
          400: errors[400],
          401: errors[401],
        },
      },
    },
    '/api/jobs/docker-archive': {
      post: {
        tags: ['Jobs'],
        summary: 'Send a Docker image as a .tar file (made with docker save)',
        operationId: 'createJobFromArchive',
        security: [{ session: [] }],
        requestBody: {
          required: true,
          content: { 'multipart/form-data': { schema: ref('DockerArchiveBody') } },
        },
        responses: {
          201: { description: 'Job created, already QUEUED', content: json(ref('CreatedJob')) },
          400: errors[400],
          401: errors[401],
          403: errors[403],
          413: error('The file is too big'),
        },
      },
    },
    '/api/jobs/{id}': {
      get: {
        tags: ['Jobs'],
        summary: 'Everything about a job: state, code, output and where it ran',
        operationId: 'getJob',
        security: [{ session: [] }],
        parameters: [jobId],
        responses: {
          200: { description: 'The job', content: json(ref('Job')) },
          401: errors[401],
          404: errors[404],
        },
      },
    },
    '/api/jobs/{id}/commands': {
      post: {
        tags: ['Jobs'],
        summary: 'Mini terminal: run a command next to the compiled program of a job',
        operationId: 'runCommand',
        description:
          'The command (e.g. `./program 1000`, `ls -l`, `nvidia-smi`) runs with `sh -c` in the folder of the program, as a new job that goes straight to the queue, with the same isolation and limits. Nothing is kept between commands. Follow it with `GET /api/jobs/{id}` of the new job.',
        security: [{ session: [] }],
        parameters: [jobId],
        requestBody: { required: true, content: json(ref('CommandBody')) },
        responses: {
          201: {
            description: 'The command, as a new QUEUED job',
            content: json(ref('CreatedJob')),
          },
          400: errors[400],
          401: errors[401],
          403: errors[403],
          404: errors[404],
          409: error(
            'The job has no compiled program (e.g. it did not compile, or it is a Docker job)',
          ),
        },
      },
    },
    '/api/agents': {
      get: {
        tags: ['Providers'],
        summary: 'Provider machines connected right now',
        operationId: 'listAgents',
        security: [{ session: [] }],
        responses: {
          200: {
            description: 'The machines',
            content: json({ type: 'array', items: ref('Agent') }),
          },
          401: errors[401],
          403: errors[403],
        },
      },
    },
    '/api/agents/jobs': {
      get: {
        tags: ['Providers'],
        summary: 'Jobs that ran on the machines, with search, filters, order and pages',
        operationId: 'listExecutedJobs',
        security: [{ session: [] }],
        parameters: queryOf(executedJobsQuerySchema),
        responses: {
          200: {
            description: 'One page of the jobs and how many match in total',
            content: json(ref('ExecutedJobList')),
          },
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      },
    },
    '/api/agents/stats': {
      get: {
        tags: ['Providers'],
        summary: 'Accumulated use of the GPUs of the machines, and jobs per day',
        operationId: 'getProviderStats',
        security: [{ session: [] }],
        parameters: queryOf(statsQuerySchema),
        responses: {
          200: { description: 'The figures', content: json(ref('ProviderStats')) },
          400: errors[400],
          401: errors[401],
          403: errors[403],
        },
      },
    },
    '/api/agent/jobs/{id}/binary': {
      get: {
        tags: ['Agent'],
        summary: 'Download the compiled program of a RUNNING job',
        operationId: 'downloadBinary',
        security: [{ agentToken: [] }],
        parameters: [jobId],
        responses: {
          200: { description: 'The binary', content: { 'application/octet-stream': {} } },
          401: error('Missing or wrong agent token'),
          404: errors[404],
        },
      },
    },
    '/api/agent/jobs/{id}/archive': {
      get: {
        tags: ['Agent'],
        summary: 'Download the uploaded .tar of a RUNNING Docker job',
        operationId: 'downloadArchive',
        security: [{ agentToken: [] }],
        parameters: [jobId],
        responses: {
          200: { description: 'The image', content: { 'application/x-tar': {} } },
          401: error('Missing or wrong agent token'),
          404: errors[404],
        },
      },
    },
  },
};
