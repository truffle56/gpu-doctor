# syntax=docker/dockerfile:1

# Stage 1: Build all 8 frontend plugins sequentially using a shared npm cache
# (avoids 8 parallel npm ci processes exhausting Docker Desktop memory on a fresh clone)
FROM node:22-alpine AS builder

WORKDIR /build
COPY shared/src ./shared/src
COPY scripts/sync-shared.mjs ./scripts/sync-shared.mjs
COPY plugins ./plugins

RUN --mount=type=cache,target=/root/.npm \
    set -e; \
    for plugin in \
      gpudoctor-live-panel \
      gpudoctor-stream-datasource \
      gpudoctor-health-panel \
      gpudoctor-ai-panel \
      gpudoctor-benchmark-panel \
      gpudoctor-faultlog-panel \
      gpudoctor-correlation-panel \
      gpudoctor-efficiency-panel; do \
      echo "=== Building $plugin ==="; \
      cd "/build/plugins/$plugin"; \
      if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi; \
      npm run build; \
      rm -rf node_modules; \
    done

# Stage 2: Grafana with all 8 built plugins and provisioned datasource & dashboard
FROM grafana/grafana:11.6.0

COPY --from=builder /build/plugins/gpudoctor-live-panel/dist /var/lib/grafana/plugins/gpudoctor-live-panel
COPY --from=builder /build/plugins/gpudoctor-stream-datasource/dist /var/lib/grafana/plugins/gpudoctor-stream-datasource
COPY --from=builder /build/plugins/gpudoctor-health-panel/dist /var/lib/grafana/plugins/gpudoctor-health-panel
COPY --from=builder /build/plugins/gpudoctor-ai-panel/dist /var/lib/grafana/plugins/gpudoctor-ai-panel
COPY --from=builder /build/plugins/gpudoctor-benchmark-panel/dist /var/lib/grafana/plugins/gpudoctor-benchmark-panel
COPY --from=builder /build/plugins/gpudoctor-faultlog-panel/dist /var/lib/grafana/plugins/gpudoctor-faultlog-panel
COPY --from=builder /build/plugins/gpudoctor-correlation-panel/dist /var/lib/grafana/plugins/gpudoctor-correlation-panel
COPY --from=builder /build/plugins/gpudoctor-efficiency-panel/dist /var/lib/grafana/plugins/gpudoctor-efficiency-panel
COPY provisioning/datasources/gpudoctor.yml /etc/grafana/provisioning/datasources/gpudoctor.yml
COPY provisioning/dashboards/ /etc/grafana/provisioning/dashboards/

ENV GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=gpudoctor-live-panel,gpudoctor-stream-datasource,gpudoctor-health-panel,gpudoctor-ai-panel,gpudoctor-benchmark-panel,gpudoctor-faultlog-panel,gpudoctor-correlation-panel,gpudoctor-efficiency-panel
