import type { DataFrame } from '@grafana/data';
import { HealthAssessment, HealthPanelOptions, HealthSnapshot, SensorStats, ThrottleFlag } from './types';

/**
 * NVIDIA NVML clocks_event_reasons.active bitmask definitions.
 * Note: 0x4 (SW Power Cap) and 0x4C (SW Power Cap + HW Slowdown + HW Thermal Slowdown)
 * occur in normal gaming on this RTX 2070; a flag alone is NOT an anomaly or fault label.
 */
const THROTTLE_BITS: readonly ThrottleFlag[] = [
  { bit: 0x0001, hex: '0x1', label: 'GPU Idle', severity: 'info' },
  { bit: 0x0002, hex: '0x2', label: 'App Clocks Setting', severity: 'info' },
  { bit: 0x0004, hex: '0x4', label: 'SW Power Cap', severity: 'info' },
  { bit: 0x0008, hex: '0x8', label: 'HW Slowdown', severity: 'warning' },
  { bit: 0x0010, hex: '0x10', label: 'Sync Boost', severity: 'info' },
  { bit: 0x0020, hex: '0x20', label: 'SW Thermal Slowdown', severity: 'warning' },
  { bit: 0x0040, hex: '0x40', label: 'HW Thermal Slowdown', severity: 'warning' },
  { bit: 0x0080, hex: '0x80', label: 'HW Power Brake', severity: 'warning' },
  { bit: 0x0100, hex: '0x100', label: 'Display Clock Setting', severity: 'info' },
];

const SENSOR_META: ReadonlyArray<{ id: string; label: string; unit: string }> = [
  { id: 'temp_c', label: 'Temperature', unit: '°C' },
  { id: 'util_pct', label: 'Utilisation', unit: '%' },
  { id: 'power_w', label: 'Power', unit: 'W' },
  { id: 'fan_pct', label: 'Fan', unit: '%' },
  { id: 'clock_mhz', label: 'SM Clock', unit: 'MHz' },
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function decodeThrottleReasons(mask: number | null): ThrottleFlag[] {
  if (mask === null || !Number.isFinite(mask) || mask <= 0) {
    return [];
  }
  const intMask = Math.trunc(mask);
  const flags: ThrottleFlag[] = [];
  for (const def of THROTTLE_BITS) {
    if ((intMask & def.bit) !== 0) {
      flags.push(def);
    }
  }
  return flags;
}

export function formatHexMask(mask: number | null): string {
  if (mask === null || !Number.isFinite(mask)) {
    return '—';
  }
  return `0x${Math.trunc(mask).toString(16).toUpperCase()}`;
}

/**
 * Documented GPU health score (0–100):
 *   tempPenalty     = clamp((temp_c - tempWarningC) / (tempCriticalC - tempWarningC), 0, 1) * 45
 *   powerPenalty    = clamp((power_w - powerWarningW) / 50, 0, 1) * 25
 *   throttlePenalty = min(30, 15 * count(active warning-level HW/thermal throttle bits))
 *   score           = clamp(round(100 - tempPenalty - powerPenalty - throttlePenalty), 0, 100)
 *
 * fan_pct > 100 or brief drops to 0 are never penalized; 0x1 (Idle) and 0x4 (SW Power Cap) are not penalized.
 */
export function computeHealthScore(
  tempC: number | null,
  powerW: number | null,
  throttleMask: number | null,
  opts: Pick<HealthPanelOptions, 'tempWarningC' | 'tempCriticalC' | 'powerWarningW'>
): HealthAssessment {
  const warnT = opts.tempWarningC;
  const critT = Math.max(warnT + 1, opts.tempCriticalC);
  const warnP = opts.powerWarningW;

  const tempPenalty = tempC === null ? 0 : clamp((tempC - warnT) / (critT - warnT), 0, 1) * 45;
  const powerPenalty = powerW === null ? 0 : clamp((powerW - warnP) / 50, 0, 1) * 25;
  const warningFlags = decodeThrottleReasons(throttleMask).filter((f) => f.severity === 'warning');
  const throttlePenalty = Math.min(30, warningFlags.length * 15);

  const score = clamp(Math.round(100 - tempPenalty - powerPenalty - throttlePenalty), 0, 100);
  const status = score >= 80 ? 'Healthy' : score >= 50 ? 'Watch' : 'Critical';
  const color = score >= 80 ? '#22C55E' : score >= 50 ? '#F59E0B' : '#EF4444';

  return {
    score,
    status,
    color,
    breakdown: {
      tempPenalty: Math.round(tempPenalty * 10) / 10,
      powerPenalty: Math.round(powerPenalty * 10) / 10,
      throttlePenalty: Math.round(throttlePenalty * 10) / 10,
    },
  };
}

function toNumbers(values: { length: number; [index: number]: unknown }): number[] {
  const out: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v === 'number' && Number.isFinite(v)) {
      out.push(v);
    }
  }
  return out;
}

export function extractHealthSnapshot(frames: readonly DataFrame[]): HealthSnapshot {
  for (const frame of frames) {
    const numFields = frame.fields.filter((f) => f.type === 'number');
    if (numFields.length === 0) {
      continue;
    }
    const fieldMap = new Map(numFields.map((f) => [f.name, f]));
    const sensors: SensorStats[] = [];
    let hasAnyValue = false;

    for (const meta of SENSOR_META) {
      const f = fieldMap.get(meta.id);
      if (!f) {
        continue;
      }
      const nums = toNumbers(f.values);
      if (nums.length > 0) {
        hasAnyValue = true;
      }
      const sum = nums.reduce((a, b) => a + b, 0);
      sensors.push({
        id: meta.id,
        label: meta.label,
        unit: meta.unit,
        current: nums.length > 0 ? nums[nums.length - 1] : null,
        min: nums.length > 0 ? Math.min(...nums) : null,
        mean: nums.length > 0 ? sum / nums.length : null,
        max: nums.length > 0 ? Math.max(...nums) : null,
        count: nums.length,
        recent: nums.slice(-40),
      });
    }

    const throttleField = fieldMap.get('throttle_reasons');
    const throttleNums = throttleField ? toNumbers(throttleField.values) : [];
    const throttleMask = throttleNums.length > 0 ? throttleNums[throttleNums.length - 1] : null;

    if (sensors.length > 0 || throttleMask !== null) {
      return { sensors, throttleMask, hasData: hasAnyValue || throttleMask !== null };
    }
  }

  return { sensors: [], throttleMask: null, hasData: false };
}

export function formatSensorValue(value: number | null, unit: string): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  const num = Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(1);
  return unit === '°C' || unit === '%' ? `${num}${unit}` : `${num} ${unit}`;
}
