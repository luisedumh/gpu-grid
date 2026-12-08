import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { openApiDocument } from '../docs/openapi.js';

/**
 * API documentation (SCRUM-54):
 * GET /api/docs — Swagger UI, to read the API and try each route from the browser
 * GET /api/docs/openapi.json — the OpenAPI 3.1 description, for other tools
 */
export const docsRouter = Router();

docsRouter.get('/openapi.json', (_req, res) => {
  res.json(openApiDocument);
});

docsRouter.use(
  '/',
  swaggerUi.serve,
  swaggerUi.setup(openApiDocument, {
    customSiteTitle: 'GPU Grid API',
    swaggerOptions: {
      // The session cookie is sent with "Try it out", like in the app
      withCredentials: true,
      tryItOutEnabled: false,
    },
  }),
);
