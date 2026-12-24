# GPU Doctor

**Developed by Muhammet Salih Coşkun, Fall 2026**

**Demo video (YouTube):** https://youtu.be/OD2nzhyXApI

A frontend-only TypeScript Grafana plugin suite (1 data source + 7 panel plugins + a Node/TypeScript WebSocket telemetry server) that monitors an NVIDIA RTX 2070 GPU in real time and evaluates whether a small browser-side autoencoder can detect GPU faults better or earlier than simple rules and classical statistics.

> **Research question:** *Can a small browser-side autoencoder detect GPU faults better or earlier than simple rules and classical statistics?*
> **Honest answer:** **No.** On this single-GPU dataset with identical 99th-percentile threshold calibration, classical **Mahalanobis distance** (`63.4%` F1, `0.51%` clean-test FPR, `40/40` fault runs detected) outperforms the `6-8-3-8-6` TensorFlow.js autoencoder (`3.5%` F1, `0.91%` clean-test FPR, `11/40` detected) across every synthetic fault.

---

## Claimed Bonuses (Per `REQUIREMENTS.md`)

Only features that are implemented, verified, and working in this repository are listed below.

| Requirement / Bonus | Where in the code | How to see it |
|---|---|---|
| **Mandatory: Plugin loads + student name visible (90%)** | `plugins/gpudoctor-live-panel/` (`LivePanel.tsx`), `shared/src/branding.ts`, and all 7 other plugins | Run `docker compose up --build -d`, open `http://localhost:3000/d/gpudoctor-overview`; every panel and both datasource editors display `Developed by Muhammet Salih Coşkun, Fall 2026` |
| **Data source plugin (`Datasource add`)** | `plugins/gpudoctor-stream-datasource/` (`datasource.ts`, `ConfigEditor.tsx`, `QueryEditor.tsx`, `frames.ts`) | Open `http://localhost:3000/connections/datasources/edit/gpudoctor-stream` and click **Save & test** |
| **Data source operations (`Datasource ops`)** | `shared/src/operations.ts`, `plugins/gpudoctor-stream-datasource/src/query.ts`, `QueryEditor.tsx` | Open any panel's **Edit** view (`?editPanel=1`) and switch Mode (`Stream`/`History`), Metrics, Operation (`None`, `Moving average`, `Downsample` `avg`/`min`/`max`, `Rate of change`), Window, and Synthetic Fault / Intensity |
| **Data source usage (`Datasource usage`)** | `provisioning/datasources/gpudoctor.yml`, `provisioning/dashboards/gpudoctor-overview.json` | All 7 panels on the provisioned overview dashboard query the provisioned default `GPU Doctor Stream` datasource |
| **WebSocket live data (`WebSocket`)** | `telemetry-server/src/server.ts`, `replaySource.ts`, `liveSource.ts`; `plugins/gpudoctor-stream-datasource/src/connection.ts` | Live samples stream over `ws://localhost:8787` (CSV replay by default, `--live` `nvidia-smi` on host) with real ping/pong health check, exponential-backoff reconnect, and socket cleanup on unsubscribe |
| **Panel features & interactivity (`Panel ops`)** | `plugins/gpudoctor-live-panel/src/components/LiveChart.tsx`, `LivePanel.tsx`, plus all 6 additional panels | Hover tooltips, drag-to-zoom + Reset zoom, legend toggles, threshold lines, raw vs. 0–100% scale, clickable sensor cards + sparklines, live threshold slider, live browser retrain, live benchmark runner + CSV export, clickable correlation cells, OLS scatter tooltip |
| **6 additional panels (`Additional panel` × 6)** | `plugins/gpudoctor-{health,ai,benchmark,faultlog,correlation,efficiency}-panel/` | All 7 panels load on `/d/gpudoctor-overview` and are registered in `GET /api/plugins/<id>/settings` |
| **Browser-side AI & evaluation (`AI`)** | `shared/src/ml/` (`features.ts`, `split.ts`, `detectors.ts`, `metrics.ts`, `benchmark.ts`), `shared/scripts/{train-model,run-benchmark}.ts`, `plugins/gpudoctor-ai-panel/`, `plugins/gpudoctor-benchmark-panel/` | View **Browser AI Autoencoder** (score chart, threshold slider, per-feature error bars, **Retrain live** with TensorFlow.js CPU loss curve) and **Detector Benchmark** (4 detectors on identical input, leakage badge, **Run benchmark**, **Export CSV**) |
| **Automated tests & CI (`Test`)** | `shared/tests/` (46 tests), `plugins/*/src/**/*.test.ts*` (27 tests) = **73 Jest unit tests**, `telemetry-server/scripts/smoke.mjs`, `.github/workflows/ci.yml` | Run `npm test` in `shared/` and each plugin, or view the GitHub Actions workflow `.github/workflows/ci.yml` |
| **Code quality (`Good code`)** | Strict TypeScript (`strict: true`, zero `any` across all tracked TypeScript files), ESLint `@typescript-eslint/no-explicit-any: error`, shared source-of-truth synced via `scripts/sync-shared.mjs` | Run `npm run typecheck` and `npm run lint` in every package |
| **Documentation (`Documentation`)** | `README.md`, `STUDY.md`, `docs/DEMO_SCRIPT.md`, `docs/SCREENSHOTS.md`, `dashboards/gpudoctor-overview.json`, `screenshots/` | Included in repository root, `docs/`, `dashboards/`, and `screenshots/` |
| **Public GitHub repo (`GitHub`)** | `https://github.com/truffle56/gpu-doctor` | Browse full commit history and CI workflow on GitHub |
| **Demo video on YouTube (`YouTube`)** | `https://youtu.be/OD2nzhyXApI` (script in `docs/DEMO_SCRIPT.md`) | Watch the 100-second live walkthrough on YouTube |

*(Not claimed here: Superset track is not used.)*

---

## Screenshots

### Live Telemetry & GPU Health Panels
![Live GPU Telemetry and GPU Health & Throttle Status](screenshots/01-live-and-health.png)

### Browser AI Autoencoder & Detector Benchmark
![Browser AI Autoencoder and Detector Benchmark](screenshots/02-ai-and-benchmark.png)

### Fault Event Timeline, Correlation Heatmap & Power Efficiency
![Fault Event Timeline, Correlation Heatmap, and Power vs. Utilisation Efficiency](screenshots/03-faultlog-corr-eff.png)

### Data Source Configuration & Live WebSocket Health Check
![GPU Doctor Stream Data Source ConfigEditor and Save & Test](screenshots/04-datasource-config.png)

### Query Editor & Panel Options
![QueryEditor and Live Panel Options](screenshots/05-query-editor-and-options.png)

### Live Browser Retraining (TensorFlow.js CPU)
![Browser AI Autoencoder Live Retrain](screenshots/06-ai-retrain-live.png)

### Grafana Light Theme Support
![GPU Doctor Overview in Grafana Light Theme](screenshots/07-light-theme.png)

---

## Architecture

```mermaid
flowchart LR
    subgraph Sources["Telemetry Sources"]
        CSV["data/normal_test.csv (default replay)"]
        SMI["nvidia-smi (--live, host only)"]
    end

    subgraph Server["telemetry-server (Node/TS :8787)"]
        WS["WebSocket & /health server"]
        FI["Per-client synthetic fault injector"]
        WS --> FI
    end

    subgraph Shared["shared/src (single source of truth)"]
        CORE["CSV parser, ops, faults, protocol, 4 ML detectors, pretrained weights"]
    end

    subgraph Browser["Grafana 11.6 in Browser (:3000)"]
        DS["gpudoctor-stream-datasource (WS reconnect + ops + DataFrames)"]
        P1["gpudoctor-live-panel"]
        P2["gpudoctor-health-panel"]
        P3["gpudoctor-ai-panel (TF.js CPU)"]
        P4["gpudoctor-benchmark-panel"]
        P5["gpudoctor-faultlog-panel"]
        P6["gpudoctor-correlation-panel"]
        P7["gpudoctor-efficiency-panel"]
        DS --> P1
        DS --> P2
        DS --> P3
        DS --> P4
        DS --> P5
        DS --> P6
        DS --> P7
    end

    CSV --> WS
    SMI --> WS
    FI -- "JSON over ws://localhost:8787" --> DS
    CORE -. "scripts/sync-shared.mjs (prebuild)" .-> Server
    CORE -. "scripts/sync-shared.mjs (prebuild)" .-> Browser
```

---

## Install & Run

### 1. Run everything with Docker only (fresh clone)

```bash
git clone https://github.com/truffle56/gpu-doctor
cd gpu-doctor
docker compose up --build -d
```

- **Grafana:** `http://localhost:3000` (login: `admin` / `admin`)
- **Provisioned overview dashboard:** `http://localhost:3000/d/gpudoctor-overview` (also exported as importable JSON at [dashboards/gpudoctor-overview.json](dashboards/gpudoctor-overview.json))
- **Telemetry server:** `ws://localhost:8787` (`GET http://localhost:8787/health`)

### 2. Optional live NVIDIA GPU mode (host only)

Stop the replay container (`docker compose stop telemetry-server`) and start the server on the host with an NVIDIA GPU:

```bash
cd telemetry-server
npm ci
npm run build
npm run start:live -- --port 8787
```

### 3. Reproducing training, benchmark, and tests

```bash
cd shared
npm ci
npm run train       # deterministic TF.js CPU training (seed=2026) -> shared/src/ml/pretrained.ts
npm run benchmark   # leakage check + 4x10 seeded eval -> shared/src/ml/benchmarkData.ts & data/benchmark_results.csv
npm run typecheck
npm run lint
npm test            # 46 unit tests (CSV, ops, faults, protocol, all 4 detectors, metrics, TF.js parity)
```

---

## Implemented Plugins (All 8)

| Plugin ID | Type | Purpose |
|---|---|---|
| `gpudoctor-stream-datasource` | Data source | WebSocket `stream` & `history` modes, operations (`none`, `moving_average`, `downsample`, `rate_of_change`), fault injection controls, health check, reconnect with exponential backoff |
| `gpudoctor-live-panel` | Panel | Primary time-series chart: multiple series, hover crosshair & tooltip, drag-to-zoom, reset zoom, legend toggles, threshold lines, raw vs. 0–100% scale |
| `gpudoctor-health-panel` | Panel | Health gauge (0–100) with documented formula, decoded NVIDIA `clocks_event_reasons.active` bitmask, clickable sensor cards with sparklines, full/compact modes |
| `gpudoctor-ai-panel` | Panel | Browser-side TensorFlow.js (CPU backend) `6-8-3-8-6` autoencoder, anomaly score timeline, threshold slider, per-sensor error bars, live retrain button with loss curve |
| `gpudoctor-benchmark-panel` | Panel | Detector comparison table across all 4 faults + overall, leakage check badge, live **Run benchmark** button, **Export CSV** |
| `gpudoctor-faultlog-panel` | Panel | Swimlane timeline and chronological event log comparing synthetic injected faults against detector triggers |
| `gpudoctor-correlation-panel` | Panel | Interactive 6×6 / 5×5 Pearson correlation heatmap with strongest-pairs list and cell inspection |
| `gpudoctor-efficiency-panel` | Panel | Power (W) vs. utilisation (%) scatter plot with OLS linear fit (`slope`, `intercept`, `R²`), temperature/fault coloring, hover tooltip |

---

## Method & Data

All recordings come from a **single NVIDIA RTX 2070 GPU** sampled at ~1 Hz via `nvidia-smi`.

| Dataset | File | Valid rows | Bad rows skipped | Time range (local) | Low-load share (`util_pct < 50%`) | High-load share (`util_pct >= 50%`) |
|---|---|---:|---:|---|---:|---:|
| Training + Calibration | `data/normal_train.csv` | 1,213 | 0 | `2026/12/24 16:33:47.022` – `16:54:31.217` | **50.5%** (`613 / 1,213`) | **49.5%** (`600 / 1,213`) |
| Evaluation (Test) | `data/normal_test.csv` | 2,735 | 1 | `2026/12/24 17:04:10.040` – `17:51:26.033` | **93.0%** (`2,543 / 2,735`) | **7.0%** (`192 / 2,735`) |

- **6 Features (`shared/src/ml/features.ts`):** `temp_c`, `util_pct`, `power_w`, `fan_pct`, `clock_mhz`, and causal 30 s temperature slope (`temp_slope_30s`). Normalized using training segments only.
- **Held-out calibration blocks (`shared/src/ml/split.ts`):** `data/normal_train.csv` is divided into 12 chronological blocks; blocks `[1, 6, 10]` (idle, gaming, cooldown; `303` rows) are held out strictly outside training (`910` rows). A 30-sample boundary guard is dropped at the start of every segment so 30 s slopes and rolling windows never cross split boundaries.
- **4 Detectors, identical input & identical calibration (`shared/src/ml/detectors.ts`):**
  1. **Static limits:** max normalized distance from training per-sensor midpoint/half-range (`p99 = 1.3895`).
  2. **Rolling z-score:** causal 60-sample trailing z-score with `0.25 × trainStd` floor (`p99 = 2.9011`).
  3. **Mahalanobis distance:** regularized `6×6` covariance inverse (`λ = 1e-3`) on normalized features (`p99 = 7.3460`).
  4. **TensorFlow.js Autoencoder (`6-8-3-8-6`, CPU backend):** MSE reconstruction error (`seed=2026`, `80` epochs, Adam `lr=0.008`, `p99 = 0.720220`).
- **Zero-leakage check (`verifyNoLeakage`):** `normal_test.csv` starts `579 s` after `normal_train.csv` ends; zero shared timestamps across train/cal/test; detectors never receive fault labels.

---

## Script-Generated Results

All numbers below are produced directly by `cd shared && npm run benchmark` (saved to [data/benchmark_results.csv](data/benchmark_results.csv) and [shared/src/ml/benchmarkData.ts](shared/src/ml/benchmarkData.ts)). Nothing was retuned on `data/normal_test.csv`.

### 1. Synthetic Fault Detection (`data/normal_test.csv`, 2,735 valid rows, 10 seeded onsets per fault)

Mean ± std across 10 seeded onsets (`seed=2026`, `intensity=1.0`, `duration=180` samples):

| Fault | Detector | Precision | Recall | F1 | FPR | Time to Detection |
|---|---|---|---|---|---|---|
| power_spike | Static limits | 10.0% ± 30.0% | 4.5% ± 13.5% | 6.2% ± 18.6% | 0.6% ± 0.2% | 0.0s ± 0.0s (1/10) |
| power_spike | Rolling z-score | 10.8% ± 4.8% | 7.0% ± 3.2% | 8.5% ± 3.8% | 4.0% ± 0.2% | 0.0s ± 0.0s (10/10) |
| power_spike | Mahalanobis distance | 93.4% ± 2.0% | 99.9% ± 0.2% | 96.6% ± 1.0% | 0.5% ± 0.2% | 0.0s ± 0.0s (10/10) |
| power_spike | Autoencoder (6-8-3-8-6) | 10.1% ± 27.8% | 1.7% ± 4.6% | 2.9% ± 8.0% | 0.9% ± 0.3% | 33.5s ± 14.2s (2/10) |
| thermal_creep | Static limits | 3.3% ± 10.0% | 0.3% ± 1.0% | 0.6% ± 1.8% | 0.6% ± 0.1% | 173.2s ± 0.0s (1/10) |
| thermal_creep | Rolling z-score | 6.6% ± 5.9% | 4.0% ± 3.4% | 5.0% ± 4.3% | 4.0% ± 0.3% | 54.8s ± 29.1s (8/10) |
| thermal_creep | Mahalanobis distance | 77.8% ± 6.7% | 29.9% ± 11.0% | 42.5% ± 12.3% | 0.5% ± 0.0% | 114.8s ± 24.9s (10/10) |
| thermal_creep | Autoencoder (6-8-3-8-6) | 5.2% ± 15.5% | 0.8% ± 2.5% | 1.4% ± 4.3% | 0.9% ± 0.1% | 166.9s ± 0.0s (1/10) |
| fan_stall | Static limits | 10.0% ± 30.0% | 0.8% ± 2.3% | 1.4% ± 4.3% | 0.6% ± 0.2% | 108.9s ± 0.0s (1/10) |
| fan_stall | Rolling z-score | 7.5% ± 6.0% | 4.6% ± 3.5% | 5.7% ± 4.5% | 4.0% ± 0.3% | 45.2s ± 48.0s (9/10) |
| fan_stall | Mahalanobis distance | 88.3% ± 4.2% | 60.9% ± 15.0% | 71.5% ± 11.1% | 0.5% ± 0.2% | 68.8s ± 26.4s (10/10) |
| fan_stall | Autoencoder (6-8-3-8-6) | 15.1% ± 23.7% | 4.8% ± 9.1% | 7.3% ± 13.2% | 1.3% ± 0.3% | 153.1s ± 31.5s (6/10) |
| power_temp_high_util_low | Static limits | 10.0% ± 30.0% | 1.2% ± 3.7% | 2.2% ± 6.5% | 0.6% ± 0.2% | 3.1s ± 0.0s (1/10) |
| power_temp_high_util_low | Rolling z-score | 10.6% ± 5.8% | 6.9% ± 3.8% | 8.4% ± 4.6% | 4.1% ± 0.3% | 0.0s ± 0.0s (10/10) |
| power_temp_high_util_low | Mahalanobis distance | 78.6% ± 9.7% | 30.3% ± 11.9% | 43.1% ± 13.9% | 0.5% ± 0.2% | 0.1s ± 0.3s (10/10) |
| power_temp_high_util_low | Autoencoder (6-8-3-8-6) | 9.6% ± 27.7% | 1.4% ± 4.2% | 2.5% ± 7.2% | 0.9% ± 0.3% | 35.1s ± 19.9s (2/10) |
| **overall** | **Static limits** | **8.3% ± 26.6%** | **1.7% ± 7.3%** | **2.6% ± 10.4%** | **0.6% ± 0.2%** | **71.3s ± 73.3s (4/40)** |
| **overall** | **Rolling z-score** | **8.9% ± 6.0%** | **5.6% ± 3.8%** | **6.9% ± 4.6%** | **4.0% ± 0.3%** | **22.8s ± 37.0s (37/40)** |
| **overall** | **Mahalanobis distance** | **84.5% ± 9.2%** | **55.3% ± 30.7%** | **63.4% ± 24.9%** | **0.5% ± 0.1%** | **45.9s ± 51.9s (40/40)** |
| **overall** | **Autoencoder (6-8-3-8-6)** | **10.0% ± 24.5%** | **2.2% ± 5.9%** | **3.5% ± 9.1%** | **1.0% ± 0.3%** | **111.2s ± 63.6s (11/40)** |

### 2. Clean-Test False Positive Rate by Load Regime (fixed cutoff: `util_pct >= 50%`)

| Detector | High-load FPR (`util_pct >= 50%`) | Low-load FPR (`util_pct < 50%`) | Overall clean-test FPR |
|---|---:|---:|---:|
| Static limits | 0.00% (`0 / 192`) | 0.67% (`17 / 2,543`) | 0.62% (`17 / 2,735`) |
| Rolling z-score | 6.77% (`13 / 192`) | 3.58% (`91 / 2,543`) | 3.80% (`104 / 2,735`) |
| Mahalanobis distance | 0.00% (`0 / 192`) | 0.55% (`14 / 2,543`) | 0.51% (`14 / 2,735`) |
| Autoencoder (6-8-3-8-6) | 0.00% (`0 / 192`) | 0.98% (`25 / 2,543`) | 0.91% (`25 / 2,735`) |

---

## Limitations & Honest Notes

1. **Synthetic faults only:** All four fault types (`power_spike`, `thermal_creep`, `fan_stall`, `power_temp_high_util_low`) are hand-written synthetic perturbations injected into healthy telemetry — not recordings of real hardware failures.
2. **Single GPU:** Both recordings come from one NVIDIA RTX 2070; thresholds and covariance structures would need re-fitting on another GPU model.
3. **Test recording length & load shift:** `data/normal_test.csv` (`47 min`, `2,735` valid rows) ran much longer than planned, mostly at low load (`93.0%` low-load vs. `50.5%` in `data/normal_train.csv`). Video playback is absent from `data/normal_train.csv`; however, because the split is defined by utilisation only (`util_pct < 50%`) and no per-row activity labels exist, the low-load false positives **cannot** be attributed to video playback — video playback is a possible cause, not an established finding.
4. **Why the autoencoder lost:** `normal_train.csv` contains only one gaming-to-idle cooldown transient. When held-out calibration block 10 captured that late cooldown dip, the 6-8-3-8-6 ReLU autoencoder's calibration MSE spiked to `1.16` (vs. `0.009` training loss), raising its 99th-percentile threshold to `0.7202` and blinding it to moderate faults. Regularized Mahalanobis distance needed far fewer parameters and exploited the strong linear coupling among GPU sensors cleanly.
5. **Hardware sensor quirks preserved:** `fan_pct` exceeds 100 (up to 111) under load and briefly drops to `0` while hot (never clipped or rejected); `throttle_reasons` `0x4` and `0x4C` occur normally in gaming and are never treated as anomaly labels.
6. **Additional study & demo material:** See [STUDY.md](STUDY.md), [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md), and [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md).
