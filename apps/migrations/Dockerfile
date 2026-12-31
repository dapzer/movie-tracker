FROM node:24.13.0-alpine AS base

RUN apk add --no-cache libc6-compat

FROM base AS pnpm-base
ARG PNPM_VERSION=10.29.1
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate

FROM pnpm-base AS turbo-base
ARG TURBO_VERSION=2.8.3
RUN npm install -g turbo@${TURBO_VERSION}
ENV TURBO_TELEMETRY_DISABLED=1

FROM turbo-base AS pruner
WORKDIR /app

COPY . .

RUN turbo prune --scope=migrations --docker

FROM pnpm-base AS installer
WORKDIR /app

COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml

RUN pnpm install --frozen-lockfile --prefer-offline

FROM installer AS builder
WORKDIR /app

COPY --from=pruner /app/out/full/ .
COPY tsconfig.json tsconfig.json
COPY turbo.json turbo.json

RUN pnpm --filter=migrations build \
  && mkdir -p /prod/migrations \
  && cp /app/apps/migrations/package.json /prod/migrations/package.json \
  && pnpm --dir /prod/migrations install --prod --config.auto-install-peers=false --ignore-scripts --prefer-offline

FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 migrations \
  && adduser --system --uid 1001 --ingroup migrations migrations

COPY --from=builder --chown=migrations:migrations /prod/migrations/package.json ./package.json
COPY --from=builder --chown=migrations:migrations /prod/migrations/node_modules ./node_modules
COPY --from=builder --chown=migrations:migrations /app/apps/migrations/dist ./dist
COPY --chown=migrations:migrations packages/database/drizzle/migrations ./migrations

USER migrations

CMD ["node", "dist/index.js"]
