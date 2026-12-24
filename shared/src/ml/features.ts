import { TelemetrySample } from '../types';

export const FEATURE_KEYS = ['temp_c', 'util_pct', 'power_w', 'fan_pct', 'clock_mhz', 'temp_slope_30s'] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export const NUM_FEATURES = FEATURE_KEYS.length;
export const TEMP_SLOPE_WINDOW_MS = 30_000;

export const FEATURE_LABELS: Readonly<Record<FeatureKey, string>> = {
  temp_c: 'Temperature (°C)',
  util_pct: 'Utilisation (%)',
  power_w: 'Power (W)',
  fan_pct: 'Fan (%)',
  clock_mhz: 'SM Clock (MHz)',
  temp_slope_30s: 'Temp slope 30 s (°C/s)',
};

export interface Normalizer {
  mean: number[];
  std: number[];
}

export interface FeatureSet {
  timestamps: number[];
  rows: number[][];
}

const STD_EPS = 1e-6;

/**
 * Extracts the 6 model features from a contiguous telemetry segment:
 * [temp_c, util_pct, power_w, fan_pct, clock_mhz, temp_slope_30s].
 *
 * Preserves fan_pct > 100 (up to 111) and brief drops to 0 while hot.
 * Missing values ([N/A]) are forward-filled from the previous valid sample in the same segment.
 * Temperature slope is strictly causal over a trailing 30 s window inside this segment only.
 */
export function extractFeatures(samples: readonly TelemetrySample[]): FeatureSet {
  const n = samples.length;
  const timestamps: number[] = new Array(n);
  const rows: number[][] = new Array(n);
  const temps: number[] = new Array(n);
  const lastValid = [0, 0, 0, 0, 0];

  let left = 0;
  for (let i = 0; i < n; i++) {
    const s = samples[i];
    timestamps[i] = s.timestamp;
    const raw = [s.temp_c, s.util_pct, s.power_w, s.fan_pct, s.clock_mhz];
    for (let j = 0; j < 5; j++) {
      const v = raw[j];
      if (v !== null && Number.isFinite(v)) {
        lastValid[j] = v;
      }
    }
    temps[i] = lastValid[0];

    const targetTime = s.timestamp - TEMP_SLOPE_WINDOW_MS;
    while (left < i && timestamps[left + 1] <= targetTime) {
      left += 1;
    }
    const dtSec = (s.timestamp - timestamps[left]) / 1000;
    const slope = dtSec >= 1 ? (temps[i] - temps[left]) / dtSec : 0;

    rows[i] = [lastValid[0], lastValid[1], lastValid[2], lastValid[3], lastValid[4], slope];
  }

  return { timestamps, rows };
}

/** Fits per-feature mean and population standard deviation on training rows only. */
export function fitNormalizer(rows: readonly number[][]): Normalizer {
  const n = rows.length;
  if (n === 0) {
    return {
      mean: new Array<number>(NUM_FEATURES).fill(0),
      std: new Array<number>(NUM_FEATURES).fill(1),
    };
  }
  const mean = new Array<number>(NUM_FEATURES).fill(0);
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    for (let j = 0; j < NUM_FEATURES; j++) {
      mean[j] += r[j];
    }
  }
  for (let j = 0; j < NUM_FEATURES; j++) {
    mean[j] /= n;
  }

  const variance = new Array<number>(NUM_FEATURES).fill(0);
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    for (let j = 0; j < NUM_FEATURES; j++) {
      const d = r[j] - mean[j];
      variance[j] += d * d;
    }
  }
  const std = variance.map((v) => Math.max(STD_EPS, Math.sqrt(v / n)));
  return { mean, std };
}

export function normalizeRow(row: readonly number[], norm: Normalizer): number[] {
  const out = new Array<number>(NUM_FEATURES);
  for (let j = 0; j < NUM_FEATURES; j++) {
    out[j] = (row[j] - norm.mean[j]) / Math.max(STD_EPS, norm.std[j]);
  }
  return out;
}

export function normalizeMatrix(rows: readonly number[][], norm: Normalizer): number[][] {
  return rows.map((r) => normalizeRow(r, norm));
}
