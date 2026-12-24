# Stage 1: Build gpudoctor-live-panel
FROM node:22-alpine AS builder-live

WORKDIR /build/plugins/gpudoctor-live-panel
COPY plugins/gpudoctor-live-panel/package.json plugins/gpudoctor-live-panel/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY plugins/gpudoctor-live-panel/ ./
RUN npm run build

# Stage 2: Build gpudoctor-stream-datasource
FROM node:22-alpine AS builder-stream

WORKDIR /build
COPY shared/src ./shared/src
COPY scripts/sync-shared.mjs ./scripts/sync-shared.mjs

WORKDIR /build/plugins/gpudoctor-stream-datasource
COPY plugins/gpudoctor-stream-datasource/package.json plugins/gpudoctor-stream-datasource/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY plugins/gpudoctor-stream-datasource/ ./
RUN npm run build

# Stage 3: Build gpudoctor-health-panel
FROM node:22-alpine AS builder-health

WORKDIR /build/plugins/gpudoctor-health-panel
COPY plugins/gpudoctor-health-panel/package.json plugins/gpudoctor-health-panel/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY plugins/gpudoctor-health-panel/ ./
RUN npm run build

# Stage 4: Build gpudoctor-ai-panel
FROM node:22-alpine AS builder-ai

WORKDIR /build
COPY shared/src ./shared/src
COPY scripts/sync-shared.mjs ./scripts/sync-shared.mjs

WORKDIR /build/plugins/gpudoctor-ai-panel
COPY plugins/gpudoctor-ai-panel/package.json plugins/gpudoctor-ai-panel/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY plugins/gpudoctor-ai-panel/ ./
RUN npm run build

# Stage 5: Build gpudoctor-benchmark-panel
FROM node:22-alpine AS builder-benchmark

WORKDIR /build
COPY shared/src ./shared/src
COPY scripts/sync-shared.mjs ./scripts/sync-shared.mjs

WORKDIR /build/plugins/gpudoctor-benchmark-panel
COPY plugins/gpudoctor-benchmark-panel/package.json plugins/gpudoctor-benchmark-panel/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY plugins/gpudoctor-benchmark-panel/ ./
RUN npm run build

# Stage 6: Grafana with all built plugins and provisioned datasource & dashboard
FROM grafana/grafana:11.6.0

COPY --from=builder-live /build/plugins/gpudoctor-live-panel/dist /var/lib/grafana/plugins/gpudoctor-live-panel
COPY --from=builder-stream /build/plugins/gpudoctor-stream-datasource/dist /var/lib/grafana/plugins/gpudoctor-stream-datasource
COPY --from=builder-health /build/plugins/gpudoctor-health-panel/dist /var/lib/grafana/plugins/gpudoctor-health-panel
COPY --from=builder-ai /build/plugins/gpudoctor-ai-panel/dist /var/lib/grafana/plugins/gpudoctor-ai-panel
COPY --from=builder-benchmark /build/plugins/gpudoctor-benchmark-panel/dist /var/lib/grafana/plugins/gpudoctor-benchmark-panel
COPY provisioning/datasources/gpudoctor.yml /etc/grafana/provisioning/datasources/gpudoctor.yml
COPY provisioning/dashboards/ /etc/grafana/provisioning/dashboards/

ENV GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=gpudoctor-live-panel,gpudoctor-stream-datasource,gpudoctor-health-panel,gpudoctor-ai-panel,gpudoctor-benchmark-panel
