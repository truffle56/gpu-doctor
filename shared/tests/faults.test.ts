import { applyFault, clampIntensity, FAULT_PARAMS, FAULT_TYPES, injectFault, isFaultType } from '../src/faults';
import { TelemetrySample } from '../src/types';

const base: TelemetrySample = {
  timestamp: 0,
  temp_c: 60,
  util_pct: 50,
  power_w: 100,
  fan_pct: 40,
  clock_mhz: 1500,
  throttle_reasons: 0,
};

function recording(n: number): TelemetrySample[] {
  return Array.from({ length: n }, (_, i) => ({ ...base, timestamp: i * 1000 }));
}

describe('fault helpers', () => {
  it('validates fault types and clamps intensity', () => {
    expect(isFaultType('fan_stall')).toBe(true);
    expect(isFaultType('meltdown')).toBe(false);
    expect(clampIntensity(2)).toBe(1);
    expect(clampIntensity(-1)).toBe(0);
    expect(clampIntensity(Number.NaN)).toBe(0);
  });
});

describe('applyFault', () => {
  it('never mutates the input and is a no-op for none / zero intensity', () => {
    const copy = { ...base };
    for (const f of FAULT_TYPES) {
      applyFault(base, f, 1, 100);
    }
    expect(base).toEqual(copy);
    expect(applyFault(base, 'none', 1, 10)).toEqual(base);
    expect(applyFault(base, 'power_spike', 0, 10)).toEqual(base);
  });
  it('power spike raises power proportionally to intensity', () => {
    expect(applyFault(base, 'power_spike', 0.5, 0).power_w).toBe(100 + FAULT_PARAMS.powerSpikeW * 0.5);
  });
  it('thermal creep ramps temperature and saturates', () => {
    expect(applyFault(base, 'thermal_creep', 1, 0).temp_c).toBe(60);
    expect(applyFault(base, 'thermal_creep', 1, 100).temp_c).toBeCloseTo(60 + 100 * FAULT_PARAMS.thermalCreepCPerS);
    expect(applyFault(base, 'thermal_creep', 1, 1e6).temp_c).toBe(60 + FAULT_PARAMS.thermalCreepMaxC);
  });
  it('fan stall stops the fan and heats the GPU', () => {
    const out = applyFault(base, 'fan_stall', 1, 60);
    expect(out.fan_pct).toBe(0);
    expect(out.temp_c).toBeGreaterThan(60);
  });
  it('power/temp high with low utilisation', () => {
    const out = applyFault(base, 'power_temp_high_util_low', 1, 60);
    expect(out.util_pct).toBe(FAULT_PARAMS.phantomUtilMaxPct);
    expect(out.power_w).toBe(100 + FAULT_PARAMS.phantomPowerW);
    expect(out.temp_c).toBeGreaterThan(60);
  });
  it('keeps null readings null and respects limits', () => {
    expect(applyFault({ ...base, power_w: null }, 'power_spike', 1, 0).power_w).toBeNull();
    expect(applyFault({ ...base, power_w: 290 }, 'power_spike', 1, 0).power_w).toBe(300);
  });
});

describe('injectFault', () => {
  it('labels only samples from onset and measures time from onset', () => {
    const { samples, labels } = injectFault(recording(10), { type: 'thermal_creep', intensity: 1, onsetIndex: 4 });
    expect(labels).toEqual([false, false, false, false, true, true, true, true, true, true]);
    expect(samples[3].temp_c).toBe(60);
    expect(samples[4].temp_c).toBe(60);
    expect(samples[9].temp_c).toBeCloseTo(60 + 5 * FAULT_PARAMS.thermalCreepCPerS);
  });
  it('supports a finite duration', () => {
    const { labels } = injectFault(recording(6), { type: 'power_spike', intensity: 1, onsetIndex: 1, durationSamples: 2 });
    expect(labels).toEqual([false, true, true, false, false, false]);
  });
  it('produces no labels for none, zero intensity or onset past the end', () => {
    expect(injectFault(recording(3), { type: 'none', intensity: 1, onsetIndex: 0 }).labels).toEqual([false, false, false]);
    expect(injectFault(recording(3), { type: 'fan_stall', intensity: 0, onsetIndex: 0 }).labels).toEqual([false, false, false]);
    expect(injectFault(recording(3), { type: 'fan_stall', intensity: 1, onsetIndex: 5 }).labels).toEqual([false, false, false]);
  });
  it('is deterministic', () => {
    const spec = { type: 'fan_stall' as const, intensity: 0.7, onsetIndex: 2 };
    expect(injectFault(recording(8), spec)).toEqual(injectFault(recording(8), spec));
  });
});
