# Admin UI image (nginx) with optional embedded Admin BFF (Node).
# Runtime: VUE_APP_AUTH_MODE=direct|bff — BFF starts in-process when mode is bff
# (or ADMIN_BFF_ENABLED=true). Same image for all instances.

# --- Optional BFF dependencies ---
FROM node:20-alpine AS bff-deps
WORKDIR /bff
COPY bff/package.json bff/package-lock.json ./
RUN npm ci --omit=dev
COPY bff/src ./src
# The Admin UI's version for the `version` of every log line (bff/src/logger.js)
COPY package.json ./admin-ui-package.json

# --- Vue Admin UI build ---
FROM node:18-alpine AS ui-builder
WORKDIR /app
RUN npm cache clean --force
COPY . .
RUN npm ci
RUN npm run build
# The hidden source maps and the bundle they describe go to the BFF, which
# translates browser errors; nginx never serves a map. The container replaces
# placeholders in the served bundle only, so the BFF keeps the built one.
RUN mkdir -p /sourcemaps/js \
  && cp dist/js/*.js /sourcemaps/js/ \
  && mv dist/js/*.js.map /sourcemaps/js/ \
  && find dist -name '*.map' -delete

# --- Runtime: nginx + node (for embedded BFF) ---
FROM nginx:alpine
WORKDIR /app

# Node runtime for optional embedded BFF (musl, matches alpine).
# Pinned on purpose: the build fails once Alpine drops this revision,
# so every Node patch is a deliberate bump here.
RUN apk add --no-cache nodejs=24.24.0-r0

COPY --from=ui-builder /app/dist .
COPY --from=bff-deps /bff /opt/admin-bff
COPY --from=ui-builder /sourcemaps /opt/admin-bff/sourcemaps

COPY build_utils/substitute_environment_variables.sh /substitute_environment_variables.sh
COPY build_utils/docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /substitute_environment_variables.sh /docker-entrypoint.sh

EXPOSE 80
ENTRYPOINT ["/docker-entrypoint.sh"]
