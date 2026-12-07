# Web server of GPU Grid: Nginx serves the built React app and forwards the API
# and the WebSockets to the backend (see nginx.conf).

# ---- Build the React app ----
FROM node:24-slim AS build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- Serve it ----
FROM nginx:stable-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
