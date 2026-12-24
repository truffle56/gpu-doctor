import React, { ChangeEvent } from 'react';
import { QueryEditorProps, SelectableValue } from '@grafana/data';
import { InlineField, InlineFieldRow, Input, MultiSelect, RadioButtonGroup, Select } from '@grafana/ui';
import type { StreamDataSource } from '../datasource';
import { normalizeQuery } from '../query';
import {
  DOWNSAMPLE_AGGS,
  DownsampleAgg,
  FAULT_LABELS,
  FAULT_TYPES,
  FaultType,
  OperationType,
  SERIES_INFO,
  SERIES_KEYS,
  SeriesKey,
} from '../shared';
import { QueryMode, StreamOptions, StreamQuery } from '../types';
import { NameLine } from './NameLine';

type Props = QueryEditorProps<StreamDataSource, StreamQuery, StreamOptions>;

const MODE_OPTIONS: Array<SelectableValue<QueryMode>> = [
  { label: 'Stream', value: 'stream' },
  { label: 'History', value: 'history' },
];
const METRIC_OPTIONS: Array<SelectableValue<SeriesKey>> = SERIES_KEYS.map((k) => ({ label: SERIES_INFO[k].label, value: k }));
const OPERATION_OPTIONS: Array<SelectableValue<OperationType>> = [
  { label: 'None', value: 'none' },
  { label: 'Moving average', value: 'moving_average' },
  { label: 'Downsample', value: 'downsample' },
  { label: 'Rate of change', value: 'rate_of_change' },
];
const AGG_OPTIONS: Array<SelectableValue<DownsampleAgg>> = DOWNSAMPLE_AGGS.map((a) => ({ label: a, value: a }));
const FAULT_OPTIONS: Array<SelectableValue<FaultType>> = FAULT_TYPES.map((f) => ({ label: FAULT_LABELS[f], value: f }));

export function QueryEditor({ query, onChange, onRunQuery }: Props): React.JSX.Element {
  const q = normalizeQuery(query);
  const update = (patch: Partial<StreamQuery>, run = true) => {
    onChange({ ...query, ...patch });
    if (run) {
      onRunQuery();
    }
  };

  return (
    <div>
      <InlineFieldRow>
        <InlineField label="Mode" tooltip="Stream: live samples. History: the whole test recording plus a summary table.">
          <RadioButtonGroup options={MODE_OPTIONS} value={q.mode} onChange={(mode) => update({ mode })} />
        </InlineField>
        <InlineField label="Metrics" grow>
          <MultiSelect
            options={METRIC_OPTIONS}
            value={q.metrics}
            onChange={(items: Array<SelectableValue<SeriesKey>>) =>
              update({ metrics: items.map((i) => i.value).filter((v): v is SeriesKey => v !== undefined) })
            }
          />
        </InlineField>
      </InlineFieldRow>
      <InlineFieldRow>
        <InlineField label="Operation">
          <Select
            width={20}
            options={OPERATION_OPTIONS}
            value={q.operation}
            onChange={(v: SelectableValue<OperationType>) => update({ operation: v.value })}
          />
        </InlineField>
        {q.operation === 'downsample' && (
          <InlineField label="Aggregation">
            <Select
              width={12}
              options={AGG_OPTIONS}
              value={q.downsampleAgg}
              onChange={(v: SelectableValue<DownsampleAgg>) => update({ downsampleAgg: v.value })}
            />
          </InlineField>
        )}
        <InlineField label="Window (samples)" tooltip="Moving-average width, downsample bucket size, or rate-of-change lag.">
          <Input
            width={10}
            type="number"
            min={1}
            value={q.windowSize}
            onChange={(e: ChangeEvent<HTMLInputElement>) => update({ windowSize: Number(e.currentTarget.value) }, false)}
            onBlur={() => onRunQuery()}
          />
        </InlineField>
      </InlineFieldRow>
      <InlineFieldRow>
        <InlineField label="Fault (synthetic)" tooltip="Injected by the telemetry server for this query only. Stream: starts now. History: starts halfway.">
          <Select
            width={36}
            options={FAULT_OPTIONS}
            value={q.fault}
            onChange={(v: SelectableValue<FaultType>) => update({ fault: v.value })}
          />
        </InlineField>
        <InlineField label="Intensity (0-1)" disabled={q.fault === 'none'}>
          <Input
            width={10}
            type="number"
            min={0}
            max={1}
            step={0.05}
            value={q.intensity}
            onChange={(e: ChangeEvent<HTMLInputElement>) => update({ intensity: Number(e.currentTarget.value) }, false)}
            onBlur={() => onRunQuery()}
          />
        </InlineField>
      </InlineFieldRow>
      <NameLine />
    </div>
  );
}
