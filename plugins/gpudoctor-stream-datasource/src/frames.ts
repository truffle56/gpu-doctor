import { createDataFrame, DataFrame, FieldType } from '@grafana/data';
import {
  applyOperation,
  DEFAULT_PASSTHROUGH,
  METRIC_KEYS,
  samplesToSeries,
  Series,
  SERIES_INFO,
  SeriesKey,
  TelemetrySample,
} from './shared';
import { NormalizedQuery } from './types';

export const INJECTED_FIELD = 'fault_injected';

const OPERATION_SUFFIX: Record<NormalizedQuery['operation'], (q: NormalizedQuery) => string> = {
  none: () => '',
  moving_average: (q) => ` (moving avg ${q.windowSize})`,
  downsample: (q) => ` (${q.downsampleAgg} per ${q.windowSize})`,
  rate_of_change: (q) => ` (rate/s, lag ${q.windowSize})`,
};

function fieldConfig(key: string, q: NormalizedQuery): { displayName: string; unit: string } {
  if (key === INJECTED_FIELD) {
    return { displayName: 'Fault injected (synthetic)', unit: 'none' };
  }
  const info = SERIES_INFO[key as SeriesKey];
  const numeric = (METRIC_KEYS as readonly string[]).includes(key);
  const suffix = numeric ? OPERATION_SUFFIX[q.operation](q) : '';
  const unit = numeric && q.operation === 'rate_of_change' ? 'none' : info.unit;
  return { displayName: `${info.label}${suffix}`, unit };
}

/** Applies the query's operation to raw samples and builds one time series frame. */
export function buildTimeSeriesFrame(q: NormalizedQuery, samples: TelemetrySample[], injected: boolean[]): DataFrame {
  const series: Series = samplesToSeries(samples, q.metrics);
  const keys: string[] = [...q.metrics];
  if (q.fault !== 'none') {
    series.values[INJECTED_FIELD] = injected.map((b) => (b ? 1 : 0));
    keys.push(INJECTED_FIELD);
  }
  const out = applyOperation(
    series,
    { type: q.operation, window: q.windowSize, agg: q.downsampleAgg },
    { ...DEFAULT_PASSTHROUGH, [INJECTED_FIELD]: 'max' }
  );
  return createDataFrame({
    refId: q.refId,
    name: 'GPU telemetry',
    fields: [
      { name: 'time', type: FieldType.time, values: out.timestamps },
      ...keys.map((key) => ({ name: key, type: FieldType.number, values: out.values[key], config: fieldConfig(key, q) })),
    ],
  });
}

/** Per-metric summary of the raw (un-operated) history, as a table frame. */
export function buildSummaryFrame(
  q: NormalizedQuery,
  samples: TelemetrySample[],
  badRows: number,
  recording: string | null,
  temporary: boolean
): DataFrame {
  const keys = q.metrics.filter((k) => k !== 'throttle_reasons');
  const stats = keys.map((key) => {
    const vals = samples.map((s) => s[key]).filter((v): v is number => v !== null);
    const sum = vals.reduce((a, b) => a + b, 0);
    return {
      metric: SERIES_INFO[key].label,
      min: vals.length ? Math.min(...vals) : null,
      mean: vals.length ? sum / vals.length : null,
      max: vals.length ? Math.max(...vals) : null,
      last: vals.length ? vals[vals.length - 1] : null,
      count: vals.length,
    };
  });
  const notices: Array<{ severity: 'info' | 'warning'; text: string }> = [
    { severity: 'info', text: `${badRows} bad CSV rows were skipped in ${recording ?? 'the recording'}.` },
  ];
  if (temporary) {
    notices.push({ severity: 'warning', text: 'normal_test.csv is missing: history uses a temporary placeholder copy.' });
  }
  return createDataFrame({
    refId: q.refId,
    name: 'Summary',
    meta: { preferredVisualisationType: 'table', notices },
    fields: [
      { name: 'metric', type: FieldType.string, values: stats.map((s) => s.metric) },
      { name: 'min', type: FieldType.number, values: stats.map((s) => s.min) },
      { name: 'mean', type: FieldType.number, values: stats.map((s) => s.mean), config: { decimals: 2 } },
      { name: 'max', type: FieldType.number, values: stats.map((s) => s.max) },
      { name: 'last', type: FieldType.number, values: stats.map((s) => s.last) },
      { name: 'count', type: FieldType.number, values: stats.map((s) => s.count) },
    ],
  });
}
