# GPU Doctor — 100-Second Demo Video Script

Target duration: **1:40 (100 seconds)** · Resolution: **1920×1080 or 1440×900** · Login before recording (`http://localhost:3000`, `admin`/`admin`), with `docker compose up --build -d` already running.

---

## Shot-by-Shot Script

### 0:00 – 0:12 · Intro & Single-Command Docker Setup (12 s)
- **Screen:** Terminal showing `docker compose ps` (`gpudoctor-grafana` and `gpudoctor-telemetry-server` both `healthy`), then switch to browser at `http://localhost:3000/d/gpudoctor-overview`.
- **Narration:**
  > "Hi, I'm Muhammet Salih Coşkun. This is GPU Doctor, an eight-plugin Grafana suite that monitors an NVIDIA RTX 2070 live over WebSocket and tests whether a small browser-side autoencoder beats classical statistics at detecting GPU faults. Everything boots from a fresh clone with one command: `docker compose up --build`."

### 0:12 – 0:24 · Data Source, Health Check & Query Options (12 s)
- **Screen:** Open `http://localhost:3000/connections/datasources/edit/gpudoctor-stream`. Point to `Developed by Muhammet Salih Coşkun, Fall 2026`. Click **Save & test** and show the green banner (`Connected to ws://localhost:8787: replay mode from normal_test.csv...`).
- **Narration:**
  > "My custom frontend data source connects from the browser to a TypeScript WebSocket server supporting CSV replay and live `nvidia-smi`. Save and Test runs a real WebSocket ping, and the query editor supports stream and history modes, moving average, downsampling, rate of change, and per-client fault injection."

### 0:24 – 0:42 · Live Telemetry & GPU Health Panels (18 s)
- **Screen:** Back on `/d/gpudoctor-overview` (top row). Hover over **Live GPU Telemetry** to show the crosshair tooltip, toggle a legend pill off and on, drag horizontally to zoom, then click **Reset zoom**. Move to **GPU Health & Throttle Status**, point to the gauge and decoded throttle bitmask (`0x4` / `0x4C`), and click the **Temperature** card to expand its min/mean/max sparkline.
- **Narration:**
  > "The primary Live panel streams multiple sensors with hover tooltips, legend toggles, threshold lines, and drag-to-zoom. Next to it, the Health panel computes a transparent health score, decodes NVIDIA's hex throttle bitmask — noting that `0x4` and `0x4C` are normal in gaming — and expands per-sensor sparklines when clicked."

### 0:42 – 1:04 · Browser-Side TensorFlow.js Autoencoder & Live Retrain (22 s)
- **Screen:** Scroll to row 2, left panel (**Browser AI Autoencoder**). Point to the live MSE timeline, per-feature error bars, and training loss curve. Drag the **Threshold** slider down briefly so the badge flips to **Anomaly**, click **p99** to restore, then click **Retrain live** so the viewer sees epochs incrementing in the browser on the CPU backend.
- **Narration:**
  > "The AI panel runs a 6-8-3-8-6 TensorFlow.js autoencoder right in the browser using six features, including 30-second temperature slope. You can inspect which sensor drives reconstruction error, adjust the threshold slider live, or retrain the network in the browser and watch the loss curve update."

### 1:04 – 1:24 · Honest Benchmark Comparison & CSV Export (20 s)
- **Screen:** Row 2, right panel (**Detector Benchmark**). Point to `Leakage check passed` and the 4 summary cards (**Mahalanobis 63.4% F1** vs. **Autoencoder 3.5% F1**). Filter the fault dropdown to `Power spike`, then back to `All faults + overall`, click **Run benchmark**, and click **Export CSV**.
- **Narration:**
  > "To answer the research question honestly, all four detectors run on identical synthetic faults injected at ten seeded onset times, with thresholds calibrated identically at the 99th percentile on held-out training blocks. The answer is no: classical Mahalanobis distance wins decisively at 63.4% F1 and 0.5% false positive rate, while the small autoencoder struggles at 3.5% F1. You can rerun the benchmark live or export the table to CSV."

### 1:24 – 1:40 · Extra Diagnostic Panels & Wrap-Up (16 s)
- **Screen:** Scroll to rows 3–4: show **Fault & Anomaly Event Timeline** (red injected bar vs. detector lanes), **Sensor Correlation Heatmap** (click `Util ↔ Power` cell), and **Power vs. Utilisation Efficiency** (point to OLS trend line and `R²`). Pause 2 seconds with `Developed by Muhammet Salih Coşkun, Fall 2026` clearly visible.
- **Narration:**
  > "Finally, three diagnostic panels explain why: the Fault Log aligns injected faults against each detector's lag, the Correlation Heatmap reveals strong linear sensor coupling that Mahalanobis exploits, and the Efficiency scatter plots power against utilisation with a live OLS fit. Thanks for watching."

---

## Pre-Recording Checklist
1. Confirm `docker compose ps` shows both containers `healthy`.
2. Let `/d/gpudoctor-overview` stream for ~30 seconds before hitting record so **Retrain live** is already enabled (`>= 25` samples).
3. Close unrelated browser tabs and hide bookmarks bar for a clean 16:9 frame.
4. Keep mouse movements deliberate and pause ~1 second on each tooltip or expanded card.
