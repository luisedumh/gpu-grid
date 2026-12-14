import { Router } from 'express';
import type { AgentSummary } from '../agents/scheduler.js';
import { requireAuth } from '../middleware/auth.js';
import { executedJobsQuerySchema, statsQuerySchema } from '../schemas/jobs.schema.js';
import { listExecutedJobs } from '../services/jobs.service.js';
import { providerStats } from '../services/stats.service.js';

/** The provider machines, for the Providers page. Only providers and administrators may see them. */
export function createAgentsRouter(listAgents: () => AgentSummary[]) {
  const router = Router();
  router.use(requireAuth('PROVIDER', 'ADMIN'));

  // GET /api/agents — machines connected right now
  router.get('/', (_req, res) => {
    res.json(listAgents());
  });

  // GET /api/agents/jobs?q=&status=&agent=&from=&to=&sort=&page= — jobs that ran on the machines
  router.get('/jobs', async (req, res) => {
    res.json(await listExecutedJobs(executedJobsQuerySchema.parse(req.query)));
  });

  // GET /api/agents/stats?days=14&tz=Europe/Madrid — accumulated use of the GPUs
  router.get('/stats', async (req, res) => {
    res.json(await providerStats(statsQuerySchema.parse(req.query)));
  });

  return router;
}
