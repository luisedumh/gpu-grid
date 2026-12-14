# GPU Grid

[![CI](https://github.com/luisedumh/gpu-grid/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/luisedumh/gpu-grid/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/luisedumh/gpu-grid/branch/develop/graph/badge.svg)](https://codecov.io/gh/luisedumh/gpu-grid)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=luisedumh_gpu-grid&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=luisedumh_gpu-grid)

Distributed GPU computing platform. Clients submit CUDA programs from the browser;
the platform compiles them and runs them on idle GPUs offered by providers.

## Repository layout

- `backend/` — REST API and job scheduler (Node.js, TypeScript, Express)
- `docker-compose.yml` — development infrastructure (PostgreSQL, Redis)

## Development setup

Requirements: Node.js (version in `.nvmrc`, use `nvm install`), Docker with Compose.

    npm install                 # root tooling (Prettier)
    docker compose up -d        # start PostgreSQL and Redis
    cd backend && npm install
    npm run dev                 # backend on http://localhost:3000
    cd frontend && npm install
    npm run dev                 # web interface on http://localhost:5173

Useful commands:

    npm run format              # format the whole repository
    docker compose down         # stop infrastructure (data is kept)
    docker compose down -v      # stop and delete all data

- `frontend/` — web interface (React, TypeScript, Vite, Tailwind)

## Dashboards and search

- **Dashboard** (clients and administrators): jobs sent and how they ended, success rate,
  GPU time used, jobs and GPU time per day, type of jobs and machines that ran them
  (`GET /api/jobs/stats`).
- **My jobs**: search by name, id or machine; filters by status, type and dates; order;
  pages; date and time of each job. The summary cards filter the list too.
- **Providers**: besides the machines connected now, the accumulated use of each GPU of
  each machine, GPU time and jobs per day (`GET /api/agents/stats`), and the jobs run with
  the same search and filters plus the machine.

The days of the charts follow the time zone of the browser (`?tz=`), and every figure
updates by itself in real time.

## API documentation

With the backend running, the whole REST API is described at
[localhost:3000/api/docs](http://localhost:3000/api/docs) (Swagger UI): every route, what
it receives and answers, and a _Try it out_ button to call it from the browser (log in
first with `POST /api/auth/login`). The OpenAPI 3.1 file is at `/api/docs/openapi.json`;
it is written in `backend/src/docs/openapi.ts`, and its request bodies come from the same
Zod schemas that validate them. A new route must be added there too (a test checks it).

## Deployment

The whole platform (database, backend and Nginx) runs on one machine with Docker Compose:

    bash deploy/setup.sh
    docker compose -f deploy/docker-compose.yml up -d --build

See [deploy/README.md](deploy/README.md).

## Continuous integration

Every push and every pull request runs `.github/workflows/ci.yml` in GitHub Actions, in two phases:

1. **Build, unit tests and smoke test**: formatting, lint, types and build of the backend,
   the frontend and the agent; their unit tests; and a smoke test that starts the built
   application and checks that it answers.
2. **Integration and end-to-end tests, and report** (only if phase 1 passed): the backend
   tests against PostgreSQL with their coverage, and the Playwright tests with the real
   `nvcc` compiler and an agent in simulation mode (GitHub has no GPU, so the `@gpu`
   test runs only on a machine with one). The summary of each run shows the result of
   every job and the coverage; the reports can be downloaded from the run.

### Code quality (SonarCloud)

When every test has passed, the job **3 · SonarCloud** analyses the code of the three parts
with [SonarCloud](https://sonarcloud.io/project/overview?id=luisedumh_gpu-grid): bugs,
vulnerabilities, security hotspots, code smells, duplications and coverage (the same lcov
reports as Codecov). In pull requests it comments on the new issues. The settings are in
`sonar-project.properties`; the token is the `SONAR_TOKEN` secret of the repository.

### Coverage (Codecov)

The CI measures the coverage of the three parts and uploads it to
[Codecov](https://app.codecov.io/gh/luisedumh/gpu-grid), with one flag each (`backend`,
`frontend`, `agent`). Codecov comments on every pull request with the change of coverage.
The settings are in `codecov.yml`. To see it on your computer:

    cd backend && npm run test:coverage     # needs the database
    cd frontend && npm run test:coverage
    cd agent && npm run test:coverage

Each one writes `coverage/lcov.info`; backend and frontend also write an HTML report
(`coverage/index.html`).

`develop` and `main` are protected: a pull request can only be merged when every job passes.
