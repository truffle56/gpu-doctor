# Build context is the repository root so scripts/sync-shared.mjs and shared/src are available.
FROM node:22-alpine AS builder

WORKDIR /build
COPY shared/src ./shared/src
COPY scripts/sync-shared.mjs ./scripts/sync-shared.mjs

WORKDIR /build/telemetry-server
COPY telemetry-server/package.json telemetry-server/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY telemetry-server/ ./
RUN npm run build

FROM node:22-alpine

WORKDIR /app
COPY telemetry-server/package.json telemetry-server/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev --no-audit --no-fund; else npm install --omit=dev --no-audit --no-fund; fi

COPY --from=builder /build/telemetry-server/dist ./dist

ENV HOST=0.0.0.0
ENV PORT=8787

EXPOSE 8787

CMD ["node", "dist/index.js", "--data-dir", "/app/data"]
