# One image for web, api and worker (they share the monorepo); the worker target adds the Claude CLI.
#   docker compose --profile app build
FROM node:24-bookworm-slim AS base
ENV CI=1 NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.23.0 && apt-get update && apt-get install -y --no-install-recommends ca-certificates tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# dependencies first, so code changes don't reinstall them
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile

FROM deps AS app
COPY . .
RUN pnpm --filter @arise/web build && chown -R node:node /app
USER node
ENTRYPOINT ["tini", "--"]

# the worker also runs `claude -p` for the owner's jobs; its login lives in the claude-home volume
FROM app AS worker
USER root
RUN npm install -g @anthropic-ai/claude-code && mkdir -p /home/node && chown -R node:node /home/node
USER node
ENV HOME=/home/node
