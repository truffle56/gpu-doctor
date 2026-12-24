# GPU Doctor

**Developed by [YOUR FULL NAME], Fall 2026**

A frontend-only TypeScript Grafana plugin suite that monitors an NVIDIA RTX 2070 GPU in real time over WebSocket and evaluates whether a small browser-side autoencoder can detect GPU faults better or earlier than simple rules and classical statistics.

> **Research question:** *Can a small browser-side autoencoder detect GPU faults better or earlier than simple rules and classical statistics?*
> **Short answer (from our reproducible evaluation below): No.** On this single-GPU dataset with identical 99th-percentile threshold calibration, classical **Mahalanobis distance** outperforms the 6-8-3-8-6 TensorFlow.js autoencoder across every synthetic fault on F1, precision, recall, and false positive rate.

---

## Quick Start (Docker only)

On a fresh clone, nothing besides Docker is required:

```bash
docker compose up --build -d
```

- Grafana: `http://localhost:3000` (default login `admin` / `admin`)
- Telemetry WebSocket server (replay of `data/normal_test.csv`): `ws://localhost:8787` (`GET http://localhost:8787/health`)
- Provisioned dashboard: **GPU Doctor — RTX 2070 Overview** (`http://localhost:3000/d/gpudoctor-overview`)

### Live GPU mode (host only, requires NVIDIA GPU + `nvidia-smi`)

```bash
cd telemetry-server
npm install
npm run build
npm run start:live -- --port 8787
```

---

## Implemented Plugins (All 8 Plugins)

| Plugin ID | Type | Description |
|---|---|---|
| `gpudoctor-stream-datasource` | Data source | WebSocket `stream` & `history` modes, moving average / downsample (`avg`/`min`/`max`) / rate-of-change operations, per-client synthetic fault injection, health check, exponential-backoff reconnect |
| `gpudoctor-live-panel` | Panel | Multi-series SVG chart, hover crosshair & tooltip, drag-to-zoom, reset zoom, interactive legend toggles, threshold lines, raw vs. 0–100% scale |
| `gpudoctor-health-panel` | Panel | Health gauge (0–100) with documented formula, decoded NVIDIA `clocks_event_reasons.active` bitmask, clickable sensor cards with sparklines, full/compact modes |
| `gpudoctor-ai-panel` | Panel | Browser-side TensorFlow.js (CPU backend) 6-8-3-8-6 autoencoder, anomaly score timeline, threshold slider, per-sensor error bars, live retrain button with loss curve |
| `gpudoctor-benchmark-panel` | Panel | Side-by-side comparison of all 4 detectors, leakage check badge, live **Run benchmark** button, **Export CSV** |
| `gpudoctor-faultlog-panel` | Panel | Swimlane timeline and chronological log of synthetic injected faults and detector anomaly episodes |
| `gpudoctor-correlation-panel` | Panel | Live Pearson correlation heatmap across GPU sensors (and optional 30 s temp slope) with pair inspection |
| `gpudoctor-efficiency-panel` | Panel | Power (W) vs. utilisation (%) scatter plot with OLS linear trend (`R²`) and temperature/fault coloring |

---

## Data & Domain Notes

All recordings come from a **single NVIDIA RTX 2070 GPU** sampled at ~1 Hz via `nvidia-smi`.

| Dataset | File | Valid rows | Skipped bad rows | Time range (local) | Low-load share (`util_pct < 50%`) | High-load share (`util_pct >= 50%`) |
|---|---|---:|---:|---|---:|---:|
| Training + Calibration | `data/normal_train.csv` | 1,213 | 0 | `2026/12/24 16:33:47.022` – `16:54:31.217` | **50.5%** (`613 / 1,213`) | **49.5%** (`600 / 1,213`) |
| Evaluation (Test) | `data/normal_test.csv` | 2,735 | 1 | `2026/12/24 17:04:10.040` – `17:51:26.033` | **93.0%** (`2,543 / 2,735`) | **7.0%** (`192 / 2,735`) |

Important caveats observed in the recordings:
- **Distribution shift & recording length:** The test recording (`data/normal_test.csv`, 47 min, `2,735` valid rows) ran much longer than planned, mostly at low load (`93.0%` low-load `util_pct < 50%` vs. `50.5%` in `data/normal_train.csv`). Video playback is absent from `data/normal_train.csv` (which contains only desktop idle, sustained gaming, and cooldown); however, because the high/low-load split is defined strictly by utilisation (`util_pct >= 50%`) and no per-row activity labels were recorded, low-load false positives cannot be attributed to video playback — video playback is noted only as one possible cause, not an established finding.
- **Sensor quirks preserved:** `fan_pct` exceeds 100 (up to 111) under load and briefly drops to `0` while hot; those rows are never clipped or rejected.
- **Throttle bitmask:** `throttle_reasons` values `0x4` (SW Power Cap) and `0x4C` occur routinely during normal gaming on this GPU and are treated as informational status flags, never as anomaly or fault labels.
- **Synthetic faults:** All evaluated faults (`power_spike`, `thermal_creep`, `fan_stall`, `power_temp_high_util_low`) are synthetic perturbations injected into `data/normal_test.csv`, not hardware failures.

---

## AI & Evaluation Methodology

- **Features (6):** `temp_c`, `util_pct`, `power_w`, `fan_pct`, `clock_mhz`, and causal 30 s temperature slope (`temp_slope_30s`). Normalised using training segments only.
- **Train / calibration split (`data/normal_train.csv`):** 12 chronological blocks; blocks `[1, 6, 10]` (idle, gaming, cooldown; `303` rows total) are held out strictly outside training (`910` rows). A 30-sample boundary guard is dropped after every split cut so 30 s slopes and rolling windows never bridge across train/calibration boundaries.
- **Identical threshold calibration:** Every detector's threshold is set to the **99th percentile** of its score on the held-out calibration blocks (`n = 213` guarded calibration samples):
  - Static limits: `1.3895`
  - Rolling z-score (60-sample causal window): `2.9011`
  - Mahalanobis distance (regularised `6×6` inverse covariance): `7.3460`
  - TensorFlow.js Autoencoder (`6-8-3-8-6`, CPU backend, `seed=2026`, `80` epochs): `0.720220`
- **Zero-leakage verification:** `normal_test.csv` begins `579 s` after `normal_train.csv` ends; train, calibration, and test have zero shared timestamps; detectors receive only raw `TelemetrySample[]` and never see fault labels.

### Reproducing All Numbers

```bash
cd shared
npm install
npm run train      # regenerates shared/src/ml/pretrained.ts (seed=2026)
npm run benchmark  # regenerates shared/src/ml/benchmarkData.ts and data/benchmark_results.csv
npm test           # runs unit tests for parser, operations, faults, detectors, metrics, and TF.js parity
```

---

## Evaluation Results

### 1. Synthetic Fault Detection (`data/normal_test.csv`, 2,735 valid rows, 10 seeded onsets per fault)

Mean ± standard deviation across 10 seeded onsets (`seed=2026`, `intensity=1.0`, `duration=180` samples):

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

Evaluated on the unmodified, fault-free `data/normal_test.csv` (`192` high-load rows, `2,543` low-load rows):

| Detector | High-load FPR (`util_pct >= 50%`) | Low-load FPR (`util_pct < 50%`) | Overall clean-test FPR |
|---|---:|---:|---:|
| Static limits | 0.00% (`0 / 192`) | 0.67% (`17 / 2,543`) | 0.62% (`17 / 2,735`) |
| Rolling z-score | 6.77% (`13 / 192`) | 3.58% (`91 / 2,543`) | 3.80% (`104 / 2,735`) |
| Mahalanobis distance | 0.00% (`0 / 192`) | 0.55% (`14 / 2,543`) | 0.51% (`14 / 2,735`) |
| Autoencoder (6-8-3-8-6) | 0.00% (`0 / 192`) | 0.98% (`25 / 2,543`) | 0.91% (`25 / 2,735`) |

**Key takeaway:** Every global detector (`Static limits`, `Mahalanobis`, `Autoencoder`) achieved `0.00%` FPR during high-load periods (`0 / 192`), and **all** of their clean-test false positives occurred during low-load periods (`util_pct < 50%`). Because the split is by utilisation only and no activity labels exist, those low-load false positives cannot be attributed to video playback — unrepresented low-load states (possibly including video playback, which is absent from training) are a plausible cause, not a confirmed finding. Meanwhile, `Rolling z-score` triggered most strongly during high-load transitions (`6.77%` high-load FPR, `3.58%` low-load FPR). Overall, classical **Mahalanobis distance** (`63.4%` F1, `0.51%` clean-test FPR, `40/40` detected) is substantially more effective than the small browser autoencoder (`3.5%` F1, `0.91%` clean-test FPR, `11/40` detected) on this dataset.
