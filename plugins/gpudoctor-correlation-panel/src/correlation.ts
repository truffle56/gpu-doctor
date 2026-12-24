import type { DataFrame } from '@grafana/data';
import { extractFeatures, FEATURE_KEYS, FEATURE_LABELS, TelemetrySample } from './shared';
import { CorrelationMatrix } from './types';

const SHORT_LABELS: readonly string[] = ['Temp', 'Util', 'Power', 'Fan', 'Clock', 'dT/30s'];

function readNum(values: { length: number; [index: number]: unknown } | undefined, i: number): number | null {
  if (!values || i >= values.length) return null;
  const v = values[i];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function framesToSamples(frames: readonly DataFrame[]): TelemetrySample[] {
  for (const frame of frames) {
    const timeField = frame.fields.find((f) => f.type === 'time');
    if (!timeField || timeField.values.length === 0) continue;
    const byName = new Map(frame.fields.map((f) => [f.name, f.values]));
    const n = timeField.values.length;
    const out: TelemetrySample[] = [];
    for (let i = 0; i < n; i++) {
      const ts = readNum(timeField.values, i);
      if (ts === null) continue;
      out.push({
        timestamp: ts,
        temp_c: readNum(byName.get('temp_c'), i),
        util_pct: readNum(byName.get('util_pct'), i),
        power_w: readNum(byName.get('power_w'), i),
        fan_pct: readNum(byName.get('fan_pct'), i),
        clock_mhz: readNum(byName.get('clock_mhz'), i),
        throttle_reasons: readNum(byName.get('throttle_reasons'), i),
      });
    }
    if (out.length > 0) return out;
  }
  return [];
}

export function pearson(xs: readonly number[], ys: readonly number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  return denom > 1e-12 ? Math.max(-1, Math.min(1, num / denom)) : 0;
}

export function computeCorrelationMatrix(
  samples: readonly TelemetrySample[],
  includeSlope: boolean
): CorrelationMatrix {
  const count = includeSlope ? 6 : 5;
  const labels = FEATURE_KEYS.slice(0, count).map((k) => FEATURE_LABELS[k]);
  const shortLabels = SHORT_LABELS.slice(0, count);

  if (samples.length < 3) {
    return { labels, shortLabels, matrix: [], sampleCount: samples.length, strongestPairs: [] };
  }

  const { rows } = extractFeatures(samples);
  const cols: number[][] = Array.from({ length: count }, (_, j) => rows.map((r) => r[j]));
  const matrix: number[][] = Array.from({ length: count }, () => new Array<number>(count).fill(0));
  const pairs: Array<{ a: string; b: string; r: number }> = [];

  for (let i = 0; i < count; i++) {
    matrix[i][i] = 1;
    for (let j = i + 1; j < count; j++) {
      const r = pearson(cols[i], cols[j]);
      matrix[i][j] = r;
      matrix[j][i] = r;
      pairs.push({ a: shortLabels[i], b: shortLabels[j], r });
    }
  }

  pairs.sort((p1, p2) => Math.abs(p2.r) - Math.abs(p1.r));
  return {
    labels,
    shortLabels,
    matrix,
    sampleCount: samples.length,
    strongestPairs: pairs.slice(0, 3),
  };
}

/** Diverging blue (-1) -> neutral (0) -> orange/red (+1) cell fill. */
export function correlationColor(r: number): string {
  const mag = Math.min(1, Math.abs(r));
  const alpha = (0.12 + mag * 0.72).toFixed(2);
  return r >= 0 ? `rgba(239, 68, 68, ${alpha})` : `rgba(56, 189, 248, ${alpha})`;
}
