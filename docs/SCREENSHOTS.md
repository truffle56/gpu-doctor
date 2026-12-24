# GPU Doctor — Screenshots Checklist

Capture these screenshots at **1440×900** or **1920×1080** in Grafana (`http://localhost:3000`, login `admin`/`admin`) after `docker compose up --build -d` has streamed for at least 30 seconds.

Save them under `docs/screenshots/` (or upload the required one directly to Moodle as requested in `REQUIREMENTS.md`).

| # | Filename | Grafana URL / State | Must Clearly Show |
|---|---|---|---|
| 1 | `01-live-and-health.png` | `/d/gpudoctor-overview` (top row) | **Live GPU Telemetry** (with active stream lines, threshold lines, hover tooltip) + **GPU Health & Throttle Status** (gauge, decoded `0x4`/`0x4C` flags, one clicked sensor card expanded with sparkline) + `Developed by Muhammet Salih Coşkun, Fall 2026` |
| 2 | `02-ai-and-benchmark.png` | `/d/gpudoctor-overview` (row 2) | **Browser AI Autoencoder** (anomaly score timeline, threshold slider, 6 per-feature error bars, training loss curve) + **Detector Benchmark** (`Leakage check passed`, 4 F1 summary cards showing Mahalanobis vs. Autoencoder, comparison table) + student name line |
| 3 | `03-faultlog-corr-eff.png` | `/d/gpudoctor-overview` (rows 3–4) | **Fault & Anomaly Event Timeline** (Injected swimlane + 4 detector lanes) + **Sensor Correlation Heatmap** (one cell selected showing `r = ...`) + **Power vs. Utilisation Efficiency** (scatter + OLS trend line + `R²`) + student name line |
| 4 | `04-datasource-config.png` | `/connections/datasources/edit/gpudoctor-stream` | WebSocket URL (`ws://localhost:8787`), Buffer size (`600`), green **Save & test** banner confirming `normal_test.csv (2735 rows, 1 bad rows skipped)`, and `Developed by Muhammet Salih Coşkun, Fall 2026` |
| 5 | `05-query-editor-and-options.png` | `/d/gpudoctor-overview?editPanel=1` | `gpudoctor-stream-datasource` **QueryEditor** (Mode, Metrics, Operation, Window, Fault, Intensity, name line) alongside `gpudoctor-live-panel` right-hand **Panel options** |
| 6 | `06-ai-retrain-live.png` | `/d/gpudoctor-overview` (row 2, after clicking **Retrain live**) | Badge showing `(retrained in browser)`, updated browser training loss curve, and **Reset pre-trained** button |
| 7 | `07-light-theme.png` | `/d/gpudoctor-overview` (after switching Grafana profile theme to **Light**) | Proof that panels adapt cleanly to Grafana's Light theme as well as Dark theme |

> **Minimum for Moodle submission (`REQUIREMENTS.md`):** Screenshot `#1` (or `#1` + `#2`) showing the plugin loaded inside Grafana with `Developed by Muhammet Salih Coşkun, Fall 2026` clearly legible.
