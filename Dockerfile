# Stage 1: Build frontend plugins
FROM node:22-alpine AS builder

WORKDIR /build/plugins/gpudoctor-live-panel
COPY plugins/gpudoctor-live-panel/package.json plugins/gpudoctor-live-panel/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY plugins/gpudoctor-live-panel/ ./
RUN npm run build

# Stage 2: Grafana with built plugins pre-installed
FROM grafana/grafana:11.6.0

COPY --from=builder /build/plugins/gpudoctor-live-panel/dist /var/lib/grafana/plugins/gpudoctor-live-panel

ENV GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=gpudoctor-live-panel
