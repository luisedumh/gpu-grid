# Deployment

GPU Grid runs on one machine with Docker Compose: PostgreSQL, the backend and an Nginx
web server. Providers connect their agents to that machine from anywhere on the network.

```
browser ──► Nginx :80 ──► /             the React app (built files)
                      ├─► /api/         backend :3000 (REST API)
                      ├─► /socket.io/   backend (real-time updates, WebSocket)
                      └─► /ws/agent     backend (provider agents, WebSocket)
backend ──► PostgreSQL (not published outside Docker)
backend ──► Docker of the machine: compiles each job with nvcc (gpugrid-compiler image)
```

## Requirements

Linux with Docker and Docker Compose, and your user in the `docker` group.
No GPU is needed on this machine: the GPUs are the providers'.

## First time

From the repository root:

    bash deploy/setup.sh
    docker compose -f deploy/docker-compose.yml up -d --build

`setup.sh` creates `deploy/.env` with new random secrets (never commit it), the data
folder (`~/gpugrid-data`) and the `gpugrid-compiler` image. The first build takes a few
minutes. Then open `http://<ip-of-this-machine>/` (or `http://localhost/`).

To make an administrator, register in the web and then:

    docker compose -f deploy/docker-compose.yml exec backend node dist/scripts/make-admin.js you@email.com

## Connecting a provider

On the provider's machine, in `agent/.env`:

    SERVER_URL="http://<ip-of-this-machine>"
    AGENT_TOKEN="<AGENT_TOKEN from deploy/.env>"

and `npm start` in `agent/`. It connects through Nginx (`/ws/agent`).

## Day to day

    docker compose -f deploy/docker-compose.yml ps              # state of the services
    docker compose -f deploy/docker-compose.yml logs -f backend # logs of the backend
    git pull && docker compose -f deploy/docker-compose.yml up -d --build   # update
    docker compose -f deploy/docker-compose.yml down            # stop (data is kept)

The database migrations are applied automatically each time the backend starts.

## Settings (deploy/.env)

| Variable                                         | Meaning                                              |
| ------------------------------------------------ | ---------------------------------------------------- |
| `HTTP_PORT`                                      | Port of the web app on this machine (80)             |
| `SECURE_COOKIES`                                 | `true` only if the app is served over HTTPS          |
| `GPUGRID_DATA`                                   | Folder for the jobs and the uploaded images          |
| `POSTGRES_PASSWORD`, `JWT_SECRET`, `AGENT_TOKEN` | Secrets created by `setup.sh`                        |
| `HOST_UID`, `HOST_GID`, `DOCKER_GID`             | The backend runs as your user, in the `docker` group |
