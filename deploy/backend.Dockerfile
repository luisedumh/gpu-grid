# Backend of GPU Grid: the REST API and the WebSocket servers (browsers and agents).

# ---- Build: install everything and compile the TypeScript ----
FROM node:24-slim AS build
# Prisma's migration engine needs OpenSSL
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN npx prisma generate && npm run build

# ---- Run ----
FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
# Docker client: each job is compiled with nvcc in a container of the host's Docker
COPY --from=docker:28-cli /usr/local/bin/docker /usr/local/bin/docker
WORKDIR /app/backend
# The container runs as the user of the host, which has no home folder here
ENV NODE_ENV=production HOME=/tmp
# node_modules is kept whole: the Prisma CLI is needed to apply the migrations
COPY --from=build /app/backend ./
EXPOSE 3000
# Brings the database up to date and starts the server
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/server.js"]
