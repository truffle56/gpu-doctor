# GPU Doctor: project blueprint and agent rules

Student name (show it exactly like this): **Muhammet Salih Coşkun**
Name line: `Developed by Muhammet Salih Coşkun, Fall 2026`

## 1. What we are building
A Grafana plugin suite that monitors an NVIDIA RTX 2070 live and detects abnormal GPU behaviour with AI running in the browser.

Research question: **Can a small browser-side autoencoder detect GPU faults better or earlier than simple rules and classical statistics?** The answer may be no. Report it either way.

This is a graded course project. The course requirements are in `REQUIREMENTS.md`. Read it before any work.

## 2. Priorities (in order)
1. A plugin builds, loads in Grafana and shows the student name. Never break this.
2. Data source, live WebSocket data, main panel.
3. AI and honest evaluation.
4. Docs, screenshots, video support.
5. Extra panels and polish.

## 3. Architecture
- Frontend-only TypeScript plugins. No Go backend.
- Scaffold each with `npx @grafana/create-plugin@latest --plugin-type=<type> --plugin-name=<name> --org-name=gpudoctor`.
- A small Node/TypeScript WebSocket server in `telemetry-server/`.
  - Default: **replay** of a recorded CSV, so no GPU is needed.
  - `--live`: reads `nvidia-smi`. Runs on the host, not in Docker.
- `shared/` holds types, parsing, fault injection and ML. A script copies it into each plugin's `src/shared/` before build. Edit only the original.
- `docker compose up --build` on a fresh clone must work with nothing but Docker. Use a multi-stage Dockerfile that builds all plugins (`dist/` is not in git).
- Provision the data source and one dashboard.
- List every plugin ID in `GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS`.

## 4. Plugins
| ID | Purpose |
|---|---|
| gpudoctor-stream-datasource | Live stream, history, fault controls |
| gpudoctor-live-panel | Primary: time series, hover, drag zoom, reset |
| gpudoctor-health-panel | Health gauge, throttle reasons, clickable sensor cards |
| gpudoctor-ai-panel | Anomaly score, threshold slider, per-sensor error bars, retrain |
| gpudoctor-benchmark-panel | Detector comparison, run button, CSV export |
| gpudoctor-faultlog-panel | Timeline of injected and detected events |
| gpudoctor-correlation-panel | Sensor correlation heatmap |
| gpudoctor-efficiency-panel | Power versus utilisation scatter |

Every panel and both data source editors show the name line.
Every panel has at least 2 real options, resize handling, light and dark theme support, empty state and error state.

## 5. Data contract
CSV columns by position: timestamp, temp_c, util_pct, power_w, fan_pct, clock_mhz, throttle_reasons.
Trim spaces. Handle `[N/A]`. Skip bad rows and count them.
`fan_pct` can exceed 100 (up to 111) and briefly drops to 0 while hot. Do not reject or clip those rows.
`throttle_reasons` is a hex bitmask; `0x4` and `0x4C` are common in normal gaming. A flag alone is not an anomaly label or a fault detection.
Replay rewrites timestamps to the current time.

Data source query options:
- mode: `stream` or `history` (returns the whole test recording)
- metrics selection
- operation: none, moving average, downsample (avg/min/max), rate of change
- window size
- fault type and intensity

Return proper Grafana DataFrames (time series and table). `testDatasource()` must really check the connection. Reconnect with backoff and show a clear error when the server is down. Close sockets on unsubscribe.

## 6. AI
Features: temp, util, power, fan, clock, and temperature slope over 30 s. Normalise using training data only.

Detectors, all run on identical input:
1. Static limits per sensor
2. Rolling z-score per sensor
3. Mahalanobis distance (classical multivariate baseline)
4. TensorFlow.js autoencoder, 6-8-3-8-6, CPU backend

Data: `data/normal_train.csv` for training, with held-out calibration blocks spread across idle, gaming and cooldown (kept out of training, not the last 20%), and `data/normal_test.csv`, a separate session, for evaluation.
Calibrate every detector's threshold the same way: 99th percentile of its score on those held-out calibration blocks.
Ship pre-trained weights made by a seeded script. The panel also has a live retrain button with a loss curve.

Synthetic faults injected into test data: power spike, thermal creep, fan stall, power/temperature high while utilisation is low.
Run each fault at 10 seeded onset times. Report precision, recall, F1, false positive rate and time to detection, with mean and spread.
Detectors must never see the fault label.

## 7. Honesty rules (non-negotiable)
- Never tune thresholds, faults, seeds or data so that one detector wins.
- Never hardcode or invent metrics. Every number in the README comes from a script that can be rerun.
- State that faults are synthetic and data comes from one GPU.
- Never claim a bonus that is not implemented and working.

## 8. Way of working
- Do only the current phase. Show a short plan, build, verify it yourself (build, typecheck, lint, tests, load in Grafana), then report and stop.
- Say plainly what failed or was skipped.
- One small git commit per working step. Never commit secrets or `node_modules`.
- Strict TypeScript, no `any`, small files.
