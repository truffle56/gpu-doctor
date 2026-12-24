import {
  aggregate,
  applyOperation,
  downsample,
  movingAverage,
  normalizeWindow,
  rateOfChange,
  samplesToSeries,
  Series,
} from '../src/operations';
import { TelemetrySample } from '../src/types';

const ts = [0, 1000, 2000, 3000, 4000];

describe('basic helpers', () => {
  it('normalizes windows to integers >= 1', () => {
    expect(normalizeWindow(0)).toBe(1);
    expect(normalizeWindow(3.9)).toBe(3);
    expect(normalizeWindow(Number.NaN)).toBe(1);
  });
  it('aggregates ignoring nulls', () => {
    expect(aggregate([1, null, 3], 'avg')).toBe(2);
    expect(aggregate([1, null, 3], 'min')).toBe(1);
    expect(aggregate([1, null, 3], 'max')).toBe(3);
    expect(aggregate([null, null], 'avg')).toBeNull();
  });
});

describe('movingAverage', () => {
  it('uses a trailing window, shorter at the start', () => {
    expect(movingAverage([1, 2, 3, 4, 5], 3)).toEqual([1, 1.5, 2, 3, 4]);
  });
  it('is the identity with window 1 and skips nulls', () => {
    expect(movingAverage([1, null, 3], 1)).toEqual([1, null, 3]);
    expect(movingAverage([1, null, 3], 2)).toEqual([1, 1, 3]);
  });
});

describe('rateOfChange', () => {
  it('returns change per second over the lag', () => {
    expect(rateOfChange(ts, [10, 12, 16, 16, 10], 1)).toEqual([null, 2, 4, 0, -6]);
    expect(rateOfChange(ts, [10, 12, 16, 16, 10], 2)).toEqual([null, null, 3, 2, -3]);
  });
  it('returns null when a value is missing or time does not advance', () => {
    expect(rateOfChange(ts, [10, null, 16, 16, 10], 1)).toEqual([null, null, null, 0, -6]);
    expect(rateOfChange([0, 0], [1, 2], 1)).toEqual([null, null]);
  });
});

describe('downsample', () => {
  const series: Series = {
    timestamps: ts,
    values: { temp_c: [1, 5, 3, null, 7], throttle_reasons: [1, 4, 4, 2, 1], flag: [0, 1, 0, 0, 0] },
  };
  it('buckets with avg/min/max and keeps a partial last bucket', () => {
    const avg = downsample(series, 2, 'avg', {});
    expect(avg.timestamps).toEqual([0, 2000, 4000]);
    expect(avg.values.temp_c).toEqual([3, 3, 7]);
    expect(downsample(series, 2, 'min', {}).values.temp_c).toEqual([1, 3, 7]);
    expect(downsample(series, 2, 'max', {}).values.temp_c).toEqual([5, 3, 7]);
  });
  it('uses last/max for passthrough columns', () => {
    const out = downsample(series, 2, 'avg', { throttle_reasons: 'last', flag: 'max' });
    expect(out.values.throttle_reasons).toEqual([4, 2, 1]);
    expect(out.values.flag).toEqual([1, 0, 0]);
  });
});

describe('applyOperation', () => {
  const samples: TelemetrySample[] = [0, 1, 2].map((i) => ({
    timestamp: i * 1000,
    temp_c: 50 + i * 2,
    util_pct: 10,
    power_w: 20,
    fan_pct: 0,
    clock_mhz: 300,
    throttle_reasons: 4,
  }));
  const series = samplesToSeries(samples, ['temp_c', 'throttle_reasons']);

  it('does not touch passthrough columns for numeric ops', () => {
    const out = applyOperation(series, { type: 'rate_of_change', window: 1, agg: 'avg' });
    expect(out.values.temp_c).toEqual([null, 2, 2]);
    expect(out.values.throttle_reasons).toEqual([4, 4, 4]);
  });
  it('returns a copy for "none"', () => {
    const out = applyOperation(series, { type: 'none', window: 5, agg: 'avg' });
    expect(out).toEqual(series);
    expect(out.values.temp_c).not.toBe(series.values.temp_c);
  });
  it('dispatches moving average and downsample', () => {
    expect(applyOperation(series, { type: 'moving_average', window: 2, agg: 'avg' }).values.temp_c).toEqual([50, 51, 53]);
    expect(applyOperation(series, { type: 'downsample', window: 3, agg: 'max' }).values.temp_c).toEqual([54]);
  });
});
