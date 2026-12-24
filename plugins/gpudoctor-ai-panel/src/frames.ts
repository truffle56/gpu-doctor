import type { DataFrame } from '@grafana/data';
import { TelemetrySample } from './shared';

function readNum(values: { length: number; [index: number]: unknown } | undefined, i: number): number | null {
  if (!values || i >= values.length) return null;
  const v = values[i];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Converts the first time-series Grafana DataFrame into TelemetrySample[]. */
export function framesToSamples(frames: readonly DataFrame[]): TelemetrySample[] {
  for (const frame of frames) {
    const timeField = frame.fields.find((f) => f.type === 'time');
    if (!timeField || timeField.values.length === 0) {
      continue;
    }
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
    if (out.length > 0) {
      return out;
    }
  }
  return [];
}
