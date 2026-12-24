# GPU Doctor — Architecture, Detectors & Oral-Defense Study Guide

**Developed by Muhammet Salih Coşkun, Fall 2026**

This document explains how data moves through GPU Doctor, how each of the four anomaly detectors works mathematically and in code, and provides 15 instructor defense questions with answers pointing directly to the implementation.

---

## 1. End-to-End Data Flow

1. **Telemetry acquisition (`telemetry-server/src/sources/`):**
   - **Replay mode (default):** `ReplaySource` (`telemetry-server/src/sources/replaySource.ts`) loads `data/normal_test.csv` via `loadRecording()` (`telemetry-server/src/recording.ts`) using `parseTelemetryCsv()` (`shared/src/csv.ts`). Every `intervalMs` (default `1000 ms`), it emits the next sample with `timestamp` rewritten to `Date.now()` and loops seamlessly.
   - **Live mode (`--live`):** `LiveSource` (`telemetry-server/src/sources/liveSource.ts`) spawns `nvidia-smi --query-gpu=timestamp,temperature.gpu,utilization.gpu,power.draw,fan.speed,clocks.current.sm,clocks_event_reasons.active --format=csv,noheader,nounits -lms 1000` on the host and parses each stdout line with `parseTelemetryLine()`.
   - **Data contract (`shared/src/csv.ts`):** Parses 7 columns strictly by position, trims whitespace, maps `[N/A]` / `[Not Supported]` to `null`, preserves `fan_pct > 100` (up to `111`) and brief drops to `0` while hot, parses hex `throttle_reasons` bitmasks, and skips/counts malformed rows (e.g., 1 truncated final row in `data/normal_test.csv`).
2. **WebSocket server & per-client fault injection (`telemetry-server/src/server.ts`):**
   - Serves HTTP `GET /health` and WebSocket on port `8787`.
   - Validates all client JSON messages with `parseClientMessage()` (`shared/src/protocol.ts`): `ping`, `subscribe`, `setFault`, and `history`.
   - Each connected client has its own `Session` (`fault`, `intensity`, `onset`). On every sample, `applyFault()` (`shared/src/faults.ts`) perturbs a copy of the sample for that client only and tags `{ type: 'sample', sample, injected }`.
   - For `history` requests, `buildHistory()` (`telemetry-server/src/history.ts`) shifts the full recording to end at `Date.now()` via `rewriteToNow()` and injects any requested fault starting halfway through (`Math.floor(samples.length / 2)`).
3. **Browser data source (`plugins/gpudoctor-stream-datasource/src/`):**
   - Frontend-only (`backend: false` in `src/plugin.json`). Connects directly from the browser to `jsonData.url` (`ws://localhost:8787`).
   - `TelemetryConnection` (`src/connection.ts`) manages long-lived streaming sockets with exponential backoff (`backoffDelay`: 1 s, 2 s, 4 s, … capped at 30 s) and closes the socket when RxJS unsubscribes (`return () => connection.close()`).
   - `requestOnce()` (`src/socket.ts`) handles single-shot `ping`/`pong` (`testDatasource()`) and `history` requests with timeouts and clean socket teardown.
   - `StreamDataSource.query()` (`src/datasource.ts`) buffers up to `bufferSize` raw samples (default `600`), runs the requested operation (`applyOperation()` in `shared/src/operations.ts`: `none`, `moving_average`, `downsample` `avg`/`min`/`max`, `rate_of_change`), and converts results into Grafana `DataFrame`s via `buildTimeSeriesFrame()` and `buildSummaryFrame()` (`src/frames.ts`).
4. **Shared code sync (`scripts/sync-shared.mjs`):**
   - `shared/src/` is the single source of truth for types, CSV parsing, operations, fault models, protocol, branding, and ML. Before every build/lint/test, `scripts/sync-shared.mjs` copies `shared/src/` into `telemetry-server/src/shared/` and each consumer plugin's `src/shared/` (gitignored).
5. **7 Grafana panels (`plugins/gpudoctor-*-panel/`):**
   - Every panel receives Grafana `PanelProps`, extracts typed telemetry from `data.series`, renders responsive SVG/HTML respecting `useTheme2()` light/dark themes, handles empty/error states, and prints `Developed by Muhammet Salih Coşkun, Fall 2026`.

---

## 2. How Each Detector Works

All four detectors consume identical 6-feature vectors produced by `extractFeatures()` (`shared/src/ml/features.ts`):
`[temp_c, util_pct, power_w, fan_pct, clock_mhz, temp_slope_30s]`, where `temp_slope_30s` is the strictly causal temperature change over the trailing 30 s window inside the same contiguous segment. Normalization (`fitNormalizer`, zero-mean / unit-std) is fitted on training segments only. Every detector's threshold is calibrated identically as the **99th percentile** (`percentile(..., 99)`) of its score on held-out calibration blocks `[1, 6, 10]` (idle, gaming, cooldown) of `data/normal_train.csv` after dropping a 30-sample boundary guard.

1. **Static limits per sensor (`fitStaticLimits`, `scoreStaticLimits` in `shared/src/ml/detectors.ts`):**
   - Records `[min_j, max_j]` on training rows for each of the 6 features (`mid_j = (min_j + max_j)/2`, `halfRange_j = (max_j - min_j)/2`).
   - Score: `max_j |x_{t,j} - mid_j| / halfRange_j` (`1.0` at the edge of the training box; `> 1.0` outside).
   - *Strength:* trivial and interpretable. *Weakness:* axis-aligned marginal box misses any fault that stays between idle and gaming extremes (e.g., +60 W during idle is still below 152 W gaming power).
2. **Rolling z-score per sensor (`fitRollingZScore`, `scoreRollingZScore` in `shared/src/ml/detectors.ts`):**
   - For each feature `j`, computes strictly causal trailing mean `μ_{t,j}` and std `σ_{t,j}` over `[t - 60, t - 1]` (never including `t`), with a variance floor `0.25 * trainStd_j` to prevent division by zero in flat idle periods.
   - Score: `max_j |x_{t,j} - μ_{t,j}| / max(σ_{t,j}, stdFloor_j)`.
   - *Strength:* fast reaction to sudden jumps (`0.0 s` TTD on `power_spike`). *Weakness:* adapts to a sustained fault after 60 s (low recall `5.6%`) and fires false positives on normal idle↔gaming transitions (`3.80%` clean-test FPR).
3. **Mahalanobis distance (`fitMahalanobis`, `scoreMahalanobis`, `invertMatrix` in `shared/src/ml/detectors.ts`):**
   - Fits training mean `μ` and regularized covariance `Σ_reg = Σ + 1e-3 · I_6` on normalized training features, and inverts `Σ_reg` via Gauss-Jordan elimination.
   - Score: `sqrt((z_t - μ)^T Σ_reg^{-1} (z_t - μ))`.
   - *Strength:* directly models the tight linear correlation among temperature, utilisation, power, fan, and SM clock with very few parameters; detects off-manifold faults even inside marginal limits (`63.4%` overall F1, `96.6%` on `power_spike`, `0.51%` clean-test FPR, `40/40` fault runs detected).
4. **TensorFlow.js Autoencoder 6-8-3-8-6 (`shared/scripts/train-model.ts`, `scoreAutoencoder`, `plugins/gpudoctor-ai-panel/src/retrain.ts`):**
   - Sequential network `Dense(8, relu) → Dense(3, relu) → Dense(8, relu) → Dense(6, linear)`, trained with Adam (`lr=0.008`, `80` epochs, MSE loss, seeded Mulberry32 Glorot initialization, TensorFlow.js CPU backend).
   - Score: per-sample MSE `mean_j (z_{t,j} - z_hat_{t,j})^2`, with per-feature squared errors exposed to `gpudoctor-ai-panel` for attribution bars.
   - *Why it lost here:* On ~790 guarded training rows with only one cooldown transient, reconstruction error on held-out cooldown calibration block 10 jumped to `1.16` (vs. `0.009` training loss), pushing its p99 threshold to `0.7202` and reducing sensitivity on test faults (`3.5%` overall F1).

---

## 3. 15 Questions an Instructor Might Ask

1. **Why is the data source frontend-only (no Go backend), and what does that mean for networking?**
   - `plugins/gpudoctor-stream-datasource/src/plugin.json` sets `"backend": false`. The browser opens the WebSocket directly to `ws://localhost:8787` (`src/socket.ts`, `src/connection.ts`), which is why `provisioning/datasources/gpudoctor.yml` configures `jsonData.url: ws://localhost:8787` (host-reachable from the user's browser) rather than a Docker-internal hostname.

2. **How do you guarantee `testDatasource()` really checks the server instead of returning a stub?**
   - `StreamDataSource.testDatasource()` (`plugins/gpudoctor-stream-datasource/src/datasource.ts`) calls `requestOnce()` (`src/socket.ts`), opens a live WebSocket to `this.url`, sends `{ type: 'ping', id }`, waits up to `4000 ms` for the matching `{ type: 'pong', id, info }` from `telemetry-server/src/server.ts`, closes the socket, and returns an error message if the server is down or times out.

3. **How do you prevent WebSocket leaks when a user leaves a dashboard or changes a query?**
   - `StreamDataSource.stream()` (`plugins/gpudoctor-stream-datasource/src/datasource.ts`) returns an RxJS teardown callback `() => connection.close()`. `TelemetryConnection.close()` (`src/connection.ts`) cancels any pending retry timer, detaches all event handlers, and closes the underlying socket.

4. **How does reconnect backoff work when the telemetry server restarts?**
   - `TelemetryConnection.scheduleRetry()` (`plugins/gpudoctor-stream-datasource/src/connection.ts`) uses `backoffDelay(attempt)` (`1 s, 2 s, 4 s, 8 s, …` capped at `30 s`), emits a `LoadingState.Error` with a clear retry message (`retryMessage()` in `datasource.ts`), resets `attempt = 0` on `onopen`, and immediately re-sends `subscribe`. Tested in `plugins/gpudoctor-stream-datasource/src/connection.test.ts`.

5. **Why did you hold out blocks `[1, 6, 10]` of 12 instead of using the last 20% of `normal_train.csv` for threshold calibration?**
   - In `data/normal_train.csv`, the last 20% is solely cooldown and post-gaming idle; it contains no sustained gaming load (~72 °C, 150 W, 105% fan). Holding out blocks `[1, 6, 10]` (`shared/src/ml/split.ts`) spans idle (block 1), gaming (block 6), and cooldown (block 10) while keeping all calibration rows completely out of training.

6. **How did you check for data leakage between training, calibration, and test?**
   - `verifyNoLeakage()` (`shared/src/ml/split.ts`, run in `shared/scripts/run-benchmark.ts`) verifies: (a) train and calibration indices/timestamps are disjoint; (b) `max(train.timestamp) < min(test.timestamp)` with a `579 s` session gap; (c) all 3 regimes appear in calibration; (d) features (`temp_slope_30s`) and rolling windows are computed per contiguous segment with a 30-sample `SPLIT_BOUNDARY_GUARD` dropped after every split cut; (e) `fitNormalizer()` and all detector fits run on training segments only; and (f) `runAllDetectors()` accepts only `TelemetrySample[]`, never ground-truth labels.

7. **Why did the autoencoder perform so much worse than Mahalanobis distance? Did you break something?**
   - No — `shared/tests/ml.test.ts` verifies that our pure-TS `forwardAutoencoder()` matches TensorFlow.js `model.predict()` on the CPU backend to `1e-5`, and training MSE drops cleanly from `0.681` to `0.009`. The honest cause is small-sample generalization under equal p99 calibration: `normal_train.csv` has only ~790 guarded training rows and one cooldown transient. Held-out cooldown block 10 caused the autoencoder's MSE to spike to `1.16`, inflating its p99 threshold to `0.7202`. Regularized Mahalanobis distance captures the linear sensor covariance with far fewer parameters and remained sensitive (`63.4%` F1 vs. `3.5%`).

8. **Can you prove the autoencoder weights and benchmark numbers are reproducible and not hardcoded?**
   - `shared/scripts/train-model.ts` uses a seeded Mulberry32 PRNG (`seed=2026`) for both Glorot initialization and minibatch shuffling and writes `shared/src/ml/pretrained.ts`. `shared/scripts/run-benchmark.ts` uses `seed=2026` to generate 10 stratified onsets per fault and writes `shared/src/ml/benchmarkData.ts` and `data/benchmark_results.csv`. Running `cd shared && npm run train && npm run benchmark` reproduces the exact numbers.

9. **Why did you implement `forwardAutoencoder()` in pure TypeScript if you use TensorFlow.js?**
   - TensorFlow.js (`@tensorflow/tfjs` CPU backend) trains the `6-8-3-8-6` model in both `shared/scripts/train-model.ts` and the live browser retrain button (`plugins/gpudoctor-ai-panel/src/retrain.ts`). Pure-TS inference (`forwardAutoencoder()` in `shared/src/ml/detectors.ts`) keeps `shared/` dependency-free so `telemetry-server`, `stream-datasource`, `benchmark-panel`, and `faultlog-panel` stay tiny (~10–28 KiB) without bundling 850 KiB of TF.js into every plugin. Parity with TF.js is enforced in `shared/tests/ml.test.ts`.

10. **Why don't you clip `fan_pct > 100` or flag `throttle_reasons = 0x4C` as an anomaly?**
    - Real RTX 2070 `nvidia-smi` readings in `data/normal_train.csv` reach `fan_pct = 111` and briefly drop to `0` while hot, and `0x4` / `0x4C` occur routinely during normal gaming. `shared/src/csv.ts` and `shared/src/faults.ts` preserve these values without clipping, and `plugins/gpudoctor-health-panel/src/health.ts` decodes `throttle_reasons` as informational hardware status rather than a fault label.

11. **Why is the test set's clean false positive rate concentrated entirely in low-load periods for the global detectors?**
    - Using the fixed cutoff `util_pct >= 50%` (`LOAD_UTIL_CUTOFF_PCT` in `shared/src/ml/benchmark.ts`), `Static limits`, `Mahalanobis`, and `Autoencoder` all had `0.00%` FPR during high-load periods (`0 / 192`), and 100% of their false positives occurred at `util_pct < 50%`. Meanwhile, `normal_test.csv` ran much longer than planned (`93.0%` low-load vs. `50.5%` in training), and video playback is absent from training — though because there are no per-row activity labels, video playback is noted only as a possible cause, not a confirmed finding.

12. **How does the Health panel's score formula work?**
    - Documented in `plugins/gpudoctor-health-panel/src/health.ts` (`computeHealthScore`) and `README.md`: `score = clamp(round(100 - tempPenalty - powerPenalty - throttlePenalty), 0, 100)`, with `tempPenalty` up to `45` pts (linear ramp from `tempWarningC` to `tempCriticalC`), `powerPenalty` up to `25` pts (linear ramp across `50 W` above `powerWarningW`), and `throttlePenalty` up to `30` pts (`15` pts per active hardware/thermal slowdown flag `0x8`/`0x20`/`0x40`/`0x80`, never penalizing `0x1` Idle or `0x4` SW Power Cap).

13. **How do operations like `moving_average` and `downsample` handle non-numeric fields like `throttle_reasons` and `fault_injected`?**
    - `applyOperation()` (`shared/src/operations.ts`) takes a `passthrough` map (`DEFAULT_PASSTHROUGH = { throttle_reasons: 'last' }`, plus `fault_injected: 'max'` in `plugins/gpudoctor-stream-datasource/src/frames.ts`). Moving average and rate of change leave passthrough columns untouched; downsampling preserves the last bitmask (`'last'`) or flags the bucket if any sample was faulty (`'max'`).

14. **Why did you change `Dockerfile` from 8 parallel builder stages to 1 sequential stage?**
    - During Phase 6 fresh-clone testing, 8 parallel `FROM node:22-alpine` stages launched 8 simultaneous `npm ci` runs (~7,200 packages) and wedged Docker Desktop's VM at 5.5 GB RAM. Switching `Dockerfile` to a single sequential `builder` stage with `--mount=type=cache,target=/root/.npm` and `rm -rf node_modules` after each plugin downloads shared packages once and builds reliably on a fresh clone.

15. **How does `telemetry-server` handle malformed CSV rows like the truncated final line in `data/normal_test.csv`?**
    - `parseTelemetryLine()` (`shared/src/csv.ts`) checks exact column count (`EXPECTED_COLUMNS = 7`), valid timestamp, valid numeric/unit/`[N/A]` metrics, and valid hex/decimal throttle mask. Any malformed row is skipped and counted in `ParseResult.badRows` (and surfaced via `GET /health`, `testDatasource()`, and the history summary table notice in `plugins/gpudoctor-stream-datasource/src/frames.ts`).
