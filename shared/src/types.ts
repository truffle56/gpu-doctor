/** Numeric sensor metrics, in CSV column order (after the timestamp). */
export const METRIC_KEYS = ['temp_c', 'util_pct', 'power_w', 'fan_pct', 'clock_mhz'] as const;
export type NumericMetricKey = (typeof METRIC_KEYS)[number];

/** Every per-sample value that can be selected in a query. */
export const SERIES_KEYS = [...METRIC_KEYS, 'throttle_reasons'] as const;
export type SeriesKey = (typeof SERIES_KEYS)[number];

export interface TelemetrySample {
  /** Unix epoch milliseconds. */
  timestamp: number;
  temp_c: number | null;
  util_pct: number | null;
  power_w: number | null;
  fan_pct: number | null;
  clock_mhz: number | null;
  /** nvidia-smi clocks_event_reasons.active bitmask. */
  throttle_reasons: number | null;
}

export interface SeriesInfo {
  label: string;
  /** Grafana unit id. */
  unit: string;
}

export const SERIES_INFO: Readonly<Record<SeriesKey, SeriesInfo>> = {
  temp_c: { label: 'Temperature', unit: 'celsius' },
  util_pct: { label: 'Utilisation', unit: 'percent' },
  power_w: { label: 'Power', unit: 'watt' },
  fan_pct: { label: 'Fan', unit: 'percent' },
  clock_mhz: { label: 'SM clock', unit: 'rotmhz' },
  throttle_reasons: { label: 'Throttle reasons', unit: 'none' },
};

export function isSeriesKey(value: unknown): value is SeriesKey {
  return typeof value === 'string' && (SERIES_KEYS as readonly string[]).includes(value);
}
