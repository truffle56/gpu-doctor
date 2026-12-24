import { SeriesKey, TelemetrySample } from './types';

export const OPERATION_TYPES = ['none', 'moving_average', 'downsample', 'rate_of_change'] as const;
export type OperationType = (typeof OPERATION_TYPES)[number];

export const DOWNSAMPLE_AGGS = ['avg', 'min', 'max'] as const;
export type DownsampleAgg = (typeof DOWNSAMPLE_AGGS)[number];

/** How non-continuous columns (bitmasks, flags) are treated instead of numeric ops. */
export type PassthroughMode = 'last' | 'max';

export interface OperationSpec {
  type: OperationType;
  /** Number of samples (moving average width, bucket size, or rate lag). */
  window: number;
  agg: DownsampleAgg;
}

export type SeriesValues = Record<string, Array<number | null>>;

export interface Series {
  timestamps: number[];
  values: SeriesValues;
}

export const DEFAULT_PASSTHROUGH: Readonly<Record<string, PassthroughMode>> = { throttle_reasons: 'last' };

export function isOperationType(value: unknown): value is OperationType {
  return typeof value === 'string' && (OPERATION_TYPES as readonly string[]).includes(value);
}

export function isDownsampleAgg(value: unknown): value is DownsampleAgg {
  return typeof value === 'string' && (DOWNSAMPLE_AGGS as readonly string[]).includes(value);
}

export function normalizeWindow(window: number): number {
  return Number.isFinite(window) ? Math.max(1, Math.floor(window)) : 1;
}

function present(values: Array<number | null>): number[] {
  return values.filter((v): v is number => v !== null && Number.isFinite(v));
}

export function aggregate(values: Array<number | null>, agg: DownsampleAgg): number | null {
  const p = present(values);
  if (p.length === 0) {
    return null;
  }
  switch (agg) {
    case 'min':
      return p.reduce((a, b) => Math.min(a, b));
    case 'max':
      return p.reduce((a, b) => Math.max(a, b));
    case 'avg':
      return p.reduce((a, b) => a + b, 0) / p.length;
  }
}

/** Trailing mean over the last `window` samples (shorter at the start), ignoring nulls. */
export function movingAverage(values: Array<number | null>, window: number): Array<number | null> {
  const w = normalizeWindow(window);
  return values.map((_, i) => aggregate(values.slice(Math.max(0, i - w + 1), i + 1), 'avg'));
}

/** Change per second between sample i and sample i - window. */
export function rateOfChange(timestamps: number[], values: Array<number | null>, window: number): Array<number | null> {
  const w = normalizeWindow(window);
  return values.map((v, i) => {
    if (i < w) {
      return null;
    }
    const prev = values[i - w];
    const dt = (timestamps[i] - timestamps[i - w]) / 1000;
    if (v === null || prev === null || !(dt > 0)) {
      return null;
    }
    return (v - prev) / dt;
  });
}

/** Groups consecutive buckets of `window` samples; bucket time is the first sample's time. */
export function downsample(
  series: Series,
  window: number,
  agg: DownsampleAgg,
  passthrough: Readonly<Record<string, PassthroughMode>> = DEFAULT_PASSTHROUGH
): Series {
  const w = normalizeWindow(window);
  const keys = Object.keys(series.values);
  const out: Series = { timestamps: [], values: Object.fromEntries(keys.map((k) => [k, []])) };
  for (let start = 0; start < series.timestamps.length; start += w) {
    const end = Math.min(start + w, series.timestamps.length);
    out.timestamps.push(series.timestamps[start]);
    for (const key of keys) {
      const bucket = series.values[key].slice(start, end);
      const mode = passthrough[key];
      let value: number | null;
      if (mode === 'last') {
        const p = present(bucket);
        value = p.length > 0 ? p[p.length - 1] : null;
      } else if (mode === 'max') {
        value = aggregate(bucket, 'max');
      } else {
        value = aggregate(bucket, agg);
      }
      out.values[key].push(value);
    }
  }
  return out;
}

function mapNumeric(
  series: Series,
  passthrough: Readonly<Record<string, PassthroughMode>>,
  fn: (values: Array<number | null>) => Array<number | null>
): Series {
  const values: SeriesValues = {};
  for (const [key, vals] of Object.entries(series.values)) {
    values[key] = key in passthrough ? vals.slice() : fn(vals);
  }
  return { timestamps: series.timestamps.slice(), values };
}

export function applyOperation(
  series: Series,
  spec: OperationSpec,
  passthrough: Readonly<Record<string, PassthroughMode>> = DEFAULT_PASSTHROUGH
): Series {
  switch (spec.type) {
    case 'none':
      return mapNumeric(series, passthrough, (v) => v.slice());
    case 'moving_average':
      return mapNumeric(series, passthrough, (v) => movingAverage(v, spec.window));
    case 'rate_of_change':
      return mapNumeric(series, passthrough, (v) => rateOfChange(series.timestamps, v, spec.window));
    case 'downsample':
      return downsample(series, spec.window, spec.agg, passthrough);
  }
}

export function samplesToSeries(samples: readonly TelemetrySample[], keys: readonly SeriesKey[]): Series {
  return {
    timestamps: samples.map((s) => s.timestamp),
    values: Object.fromEntries(keys.map((k) => [k, samples.map((s) => s[k])])),
  };
}
