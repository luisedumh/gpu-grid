import { Router } from 'express';
import type { AgentSummary } from '../agents/scheduler.js';
import { requireAuth } from '../middleware/auth.js';
import { executedJobsQuerySchema } from '../schemas/jobs.schema.js';
import { listExecutedJobs } from '../services/jobs.service.js';

/** The provider machines, for the Providers page. Only providers and administrators may see them. */
export function createAgentsRouter(listAgents: () => AgentSummary[]) {
  const router = Router();
  router.use(requireAuth('PROVIDER', 'ADMIN'));

  // GET /api/agents — machines connected right now
  router.get('/', (_req, res) => {
    res.json(listAgents());
  });

  // GET /api/agents/jobs?limit=20 — the last jobs that ran on the machines
  router.get('/jobs', async (req, res) => {
    const { limit } = executedJobsQuerySchema.parse(req.query);
    res.json(await listExecutedJobs(limit));
  });

  return router;
}
