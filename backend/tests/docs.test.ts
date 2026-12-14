import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { JOB_LIMITS } from '../src/schemas/jobs.schema.js';

/** SCRUM-54: the API is documented with OpenAPI and shown with Swagger UI. */
const app = createApp({ agentToken: 'token', listAgents: () => [] });

async function openApi() {
  const response = await request(app).get('/api/docs/openapi.json');
  expect(response.status).toBe(200);
  return response.body;
}

describe('API documentation', () => {
  it('serves Swagger UI at /api/docs', async () => {
    const page = await request(app).get('/api/docs/');

    expect(page.status).toBe(200);
    expect(page.text).toContain('swagger-ui');
  });

  it('describes every route of the API', async () => {
    const doc = await openApi();
    const routes = Object.entries(doc.paths).flatMap(([path, methods]) =>
      Object.keys(methods as object).map((method) => `${method.toUpperCase()} ${path}`),
    );

    expect(doc.openapi).toBe('3.1.0');
    expect(routes.sort()).toEqual(
      [
        'GET /api/health',
        'POST /api/auth/register',
        'POST /api/auth/login',
        'POST /api/auth/logout',
        'GET /api/auth/me',
        'GET /api/jobs',
        'POST /api/jobs',
        'POST /api/jobs/docker-archive',
        'GET /api/jobs/stats',
        'GET /api/jobs/{id}',
        'POST /api/jobs/{id}/commands',
        'GET /api/agents',
        'GET /api/agents/jobs',
        'GET /api/agents/stats',
        'GET /api/agent/jobs/{id}/binary',
        'GET /api/agent/jobs/{id}/archive',
      ].sort(),
    );
  });

  it('documents the same limits that the validation applies', async () => {
    const { schemas } = (await openApi()).components;

    expect(schemas.CudaJobBody.properties.name.maxLength).toBe(JOB_LIMITS.nameMaxLength);
    expect(schemas.CudaJobBody.properties.timeoutSeconds).toMatchObject({
      minimum: JOB_LIMITS.timeoutSecondsMin,
      maximum: JOB_LIMITS.timeoutSecondsMax,
    });
    expect(schemas.CudaJobBody.properties.files.maxItems).toBe(JOB_LIMITS.maxFiles);
    expect(schemas.DockerJobBody.required).toContain('image');
    expect(schemas.CommandBody.properties.command.maxLength).toBe(JOB_LIMITS.commandMaxLength);
    // "kind" is optional for CUDA jobs: without it, a job is CUDA
    expect(schemas.CudaJobBody.required).toEqual(['name']);
  });

  it('documents the filters of the lists and the dashboards from their validation', async () => {
    const { paths } = await openApi();
    const names = (route: string) =>
      paths[route].get.parameters.map((parameter: { name: string }) => parameter.name);

    expect(names('/api/jobs')).toEqual(
      expect.arrayContaining(['q', 'status', 'kind', 'from', 'to', 'sort', 'page', 'limit']),
    );
    expect(names('/api/agents/jobs')).toContain('agent');
    expect(names('/api/jobs/stats')).toEqual(['days', 'tz']);
    // Every parameter is explained
    for (const route of ['/api/jobs', '/api/agents/jobs', '/api/agents/stats']) {
      for (const parameter of paths[route].get.parameters) {
        expect(parameter.description, `${route} ${parameter.name}`).toBeTruthy();
      }
    }
  });

  it('every reference points to a schema that exists', async () => {
    const doc = await openApi();
    const references = [...JSON.stringify(doc).matchAll(/"#\/components\/schemas\/(\w+)"/g)];

    expect(references.length).toBeGreaterThan(0);
    for (const [, name] of references) expect(doc.components.schemas).toHaveProperty(name);
  });
});
