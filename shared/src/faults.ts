import { TelemetrySample } from './types';

/**
 * Synthetic fault models. These are hand-written approximations, not recordings
 * of real failures. Intensity is 0..1; 0 means no change.
 */
export const FAULT_TYPES = ['none', 'power_spike', 'thermal_creep', 'fan_stall', 'power_temp_high_util_low'] as const;
export type FaultType = (typeof FAULT_TYPES)[number];

export const FAULT_LABELS: Readonly<Record<FaultType, string>> = {
  none: 'None',
  power_spike: 'Power spike',
  thermal_creep: 'Thermal creep',
  fan_stall: 'Fan stall',
  power_temp_high_util_low: 'Power/temp high, utilisation low',
};

/** Parameters at intensity 1. Fixed up front; not tuned per detector. */
export const FAULT_PARAMS = {
  powerSpikeW: 90,
  thermalCreepCPerS: 0.05,
  thermalCreepMaxC: 30,
  fanStallHeatCPerS: 0.08,
  fanStallMaxC: 20,
  phantomPowerW: 60,
  phantomUtilMaxPct: 3,
  phantomHeatCPerS: 0.04,
  phantomMaxC: 15,
} as const;

const LIMITS = { tempMax: 120, pctMax: 100, powerMax: 300 } as const;

export function isFaultType(value: unknown): value is FaultType {
  return typeof value === 'string' && (FAULT_TYPES as readonly string[]).includes(value);
}

export function clampIntensity(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function shift(value: number | null, delta: number, max: number): number | null {
  return value === null ? null : clamp(value + delta, 0, max);
}

function ramp(ratePerS: number, maxDelta: number, seconds: number, intensity: number): number {
  return Math.min(ratePerS * intensity * seconds, maxDelta * intensity);
}

/** Returns a modified copy of `sample` with the fault applied `secondsSinceOnset` after onset. */
export function applyFault(
  sample: TelemetrySample,
  fault: FaultType,
  intensity: number,
  secondsSinceOnset: number
): TelemetrySample {
  const i = clampIntensity(intensity);
  const t = Math.max(0, Number.isFinite(secondsSinceOnset) ? secondsSinceOnset : 0);
  const out: TelemetrySample = { ...sample };
  if (fault === 'none' || i === 0) {
    return out;
  }
  const p = FAULT_PARAMS;
  switch (fault) {
    case 'power_spike':
      out.power_w = shift(sample.power_w, p.powerSpikeW * i, LIMITS.powerMax);
      break;
    case 'thermal_creep':
      out.temp_c = shift(sample.temp_c, ramp(p.thermalCreepCPerS, p.thermalCreepMaxC, t, i), LIMITS.tempMax);
      break;
    case 'fan_stall':
      out.fan_pct = sample.fan_pct === null ? 0 : clamp(sample.fan_pct * (1 - i), 0, LIMITS.pctMax);
      out.temp_c = shift(sample.temp_c, ramp(p.fanStallHeatCPerS, p.fanStallMaxC, t, i), LIMITS.tempMax);
      break;
    case 'power_temp_high_util_low':
      out.util_pct = sample.util_pct === null ? null : Math.min(sample.util_pct, p.phantomUtilMaxPct);
      out.power_w = shift(sample.power_w, p.phantomPowerW * i, LIMITS.powerMax);
      out.temp_c = shift(sample.temp_c, ramp(p.phantomHeatCPerS, p.phantomMaxC, t, i), LIMITS.tempMax);
      break;
  }
  return out;
}

export interface FaultSpec {
  type: FaultType;
  intensity: number;
  /** Index of the first faulty sample. */
  onsetIndex: number;
  /** Number of faulty samples; defaults to "until the end". */
  durationSamples?: number;
}

export interface InjectionResult {
  samples: TelemetrySample[];
  /** Ground truth: true where the fault is active. Never give this to detectors. */
  labels: boolean[];
}

/** Applies a fault to a copy of a recording, returning modified samples plus ground-truth labels. */
export function injectFault(samples: readonly TelemetrySample[], spec: FaultSpec): InjectionResult {
  const n = samples.length;
  const intensity = clampIntensity(spec.intensity);
  const onset = Math.max(0, Math.floor(spec.onsetIndex));
  const end = spec.durationSamples === undefined ? n : Math.min(n, onset + Math.max(0, Math.floor(spec.durationSamples)));
  const active = spec.type !== 'none' && intensity > 0 && onset < n;
  const onsetTime = active ? samples[onset].timestamp : 0;
  const labels = samples.map((_, idx) => active && idx >= onset && idx < end);
  const out = samples.map((s, idx) =>
    labels[idx] ? applyFault(s, spec.type, intensity, (s.timestamp - onsetTime) / 1000) : { ...s }
  );
  return { samples: out, labels };
}
