# syntax=docker/dockerfile:1

FROM node:24.20.0-bookworm-slim AS base

WORKDIR /app

# Prisma engines and native dependencies need OpenSSL at build and runtime.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# --- Build stage ---
FROM base AS build

COPY package.json package-lock.json tsconfig.json ./
RUN npm ci

COPY src ./src
COPY scripts ./scripts
COPY prisma ./prisma

# Build the app, then drop dev dependencies and regenerate the Prisma client
# against the production dependency tree.
RUN npm run build \
  && npm prune --omit=dev \
  && npx prisma generate

# --- Runtime stage ---
FROM base AS runner

ENV NODE_ENV=production

COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/package-lock.json ./package-lock.json
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --chown=node:node --chmod=755 entrypoint.sh ./entrypoint.sh

USER node

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 2000) + '/').then((res) => process.exit(res.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/app/entrypoint.sh"]
CMD ["node", "dist/server.js"]
