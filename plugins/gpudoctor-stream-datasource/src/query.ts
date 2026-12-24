import {
  clampIntensity,
  isDownsampleAgg,
  isFaultType,
  isOperationType,
  isSeriesKey,
  METRIC_KEYS,
  normalizeWindow,
  SeriesKey,
} from './shared';
import { NormalizedQuery, StreamQuery } from './types';

export const DEFAULT_QUERY: Omit<NormalizedQuery, 'refId'> = {
  mode: 'stream',
  metrics: [...METRIC_KEYS],
  operation: 'none',
  downsampleAgg: 'avg',
  windowSize: 10,
  fault: 'none',
  intensity: 0.5,
};

/** Fills defaults and drops invalid values so saved dashboards can never break a query. */
export function normalizeQuery(q: Partial<StreamQuery> & { refId?: string }): NormalizedQuery {
  const metrics = Array.isArray(q.metrics) ? q.metrics.filter(isSeriesKey) : [];
  const unique = Array.from(new Set<SeriesKey>(metrics));
  return {
    refId: q.refId ?? 'A',
    mode: q.mode === 'history' ? 'history' : 'stream',
    metrics: unique.length > 0 ? unique : [...DEFAULT_QUERY.metrics],
    operation: isOperationType(q.operation) ? q.operation : DEFAULT_QUERY.operation,
    downsampleAgg: isDownsampleAgg(q.downsampleAgg) ? q.downsampleAgg : DEFAULT_QUERY.downsampleAgg,
    windowSize: typeof q.windowSize === 'number' ? normalizeWindow(q.windowSize) : DEFAULT_QUERY.windowSize,
    fault: isFaultType(q.fault) ? q.fault : DEFAULT_QUERY.fault,
    intensity: typeof q.intensity === 'number' ? clampIntensity(q.intensity) : DEFAULT_QUERY.intensity,
  };
}
