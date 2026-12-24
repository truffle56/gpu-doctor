import type { DataFrame } from '@grafana/data';
import { ChartSeries, ExtractedChartData } from './types';

const PALETTE = ['#38BDF8', '#22C55E', '#F59E0B', '#A78BFA', '#F472B6', '#FB7185', '#2DD4BF'];

const UNIT_SUFFIX: Readonly<Record<string, string>> = {
  celsius: '°C',
  percent: '%',
  watt: 'W',
  rotmhz: 'MHz',
  none: '',
};

const KNOWN_UNIT: Readonly<Record<string, string>> = {
  temp_c: 'celsius',
  util_pct: 'percent',
  power_w: 'watt',
  fan_pct: 'percent',
  clock_mhz: 'rotmhz',
};

function toNumberArray(values: { length: number; [index: number]: unknown }): Array<number | null> {
  const out: Array<number | null> = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    out.push(typeof v === 'number' && Number.isFinite(v) ? v : null);
  }
  return out;
}

/** Extracts time series and optional synthetic fault flags from Grafana DataFrames. */
export function extractChartData(frames: readonly DataFrame[]): ExtractedChartData {
  for (const frame of frames) {
    const timeField = frame.fields.find((f) => f.type === 'time');
    if (!timeField || timeField.values.length === 0) {
      continue;
    }
    const timestamps = toNumberArray(timeField.values).map((v) => v ?? 0);
    const series: ChartSeries[] = [];
    let injected: boolean[] = new Array<boolean>(timestamps.length).fill(false);

    for (const field of frame.fields) {
      if (field.type !== 'number') {
        continue;
      }
      const nums = toNumberArray(field.values);
      if (field.name === 'fault_injected') {
        injected = nums.map((v) => v !== null && v > 0);
        continue;
      }
      if (field.name === 'throttle_reasons') {
        continue;
      }
      const label = field.config?.displayName ?? field.name;
      const unit = field.config?.unit ?? KNOWN_UNIT[field.name] ?? 'none';
      series.push({
        id: field.name,
        label,
        unit,
        color: PALETTE[series.length % PALETTE.length],
        values: nums,
      });
    }

    if (series.length > 0) {
      return { timestamps, series, injected };
    }
  }
  return { timestamps: [], series: [], injected: [] };
}

export function formatValue(value: number | null, unit: string): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  const suffix = UNIT_SUFFIX[unit] ?? (unit && unit !== 'none' ? ` ${unit}` : '');
  const formatted = Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(1);
  return suffix.startsWith('°') || suffix === '%' ? `${formatted}${suffix}` : suffix ? `${formatted} ${suffix}` : formatted;
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function latestValue(values: ReadonlyArray<number | null>): number | null {
  for (let i = values.length - 1; i >= 0; i--) {
    const v = values[i];
    if (v !== null && Number.isFinite(v)) {
      return v;
    }
  }
  return null;
}
