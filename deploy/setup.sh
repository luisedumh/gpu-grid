#!/usr/bin/env bash
# Prepares this machine to run GPU Grid with Docker Compose. Run it once, from the
# repository root:  bash deploy/setup.sh
# It creates deploy/.env with new random secrets, the data folder, and the nvcc image.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=deploy/.env

if [ -f "$ENV_FILE" ]; then
  echo "deploy/.env already exists: it is kept (delete it to generate new secrets)."
else
  if [ ! -S /var/run/docker.sock ]; then
    echo "Docker is not running on this machine (/var/run/docker.sock not found)." >&2
    exit 1
  fi
  cat > "$ENV_FILE" <<ENV
# Created by deploy/setup.sh on $(date +%F). Do not share it or commit it: it holds the secrets.
POSTGRES_PASSWORD=$(openssl rand -hex 16)
JWT_SECRET=$(openssl rand -hex 32)
# The providers put this same token in their agent/.env
AGENT_TOKEN=$(openssl rand -hex 24)
# Where the jobs (code and binaries) and the uploaded images are kept
GPUGRID_DATA=${GPUGRID_DATA:-$HOME/gpugrid-data}
# The backend runs as this user, in the group that may use Docker
HOST_UID=$(id -u)
HOST_GID=$(id -g)
DOCKER_GID=$(stat -c %g /var/run/docker.sock)
# Port of the web app on this machine
HTTP_PORT=80
# true only when the app is served over HTTPS
SECURE_COOKIES=false
ENV
  chmod 600 "$ENV_FILE"
  echo "Created deploy/.env with new secrets."
fi

# shellcheck disable=SC1090
set -a && . "$ENV_FILE" && set +a
mkdir -p "$GPUGRID_DATA/jobs" "$GPUGRID_DATA/uploads"
echo "Data folder: $GPUGRID_DATA"

echo "Building the compiler image (nvcc). The first time it takes a few minutes..."
docker build -t gpugrid-compiler compiler

echo
echo "Ready. Start GPU Grid with:"
echo "  docker compose -f deploy/docker-compose.yml up -d --build"
