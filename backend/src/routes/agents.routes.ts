import { Router } from 'express';
import type { AgentSummary } from '../agents/scheduler.js';
import { requireAuth } from '../middleware/auth.js';

/**
 * GET /api/agents — provider machines connected right now, for the Providers page.
 * Only providers and administrators may see them.
 */
export function createAgentsRouter(listAgents: () => AgentSummary[]) {
  const router = Router();
  router.get('/', requireAuth('PROVIDER', 'ADMIN'), (_req, res) => {
    res.json(listAgents());
  });
  return router;
}
