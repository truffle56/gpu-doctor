import React, { ChangeEvent } from 'react';
import { DataSourcePluginOptionsEditorProps } from '@grafana/data';
import { InlineField, Input } from '@grafana/ui';
import { DEFAULT_BUFFER_SIZE, DEFAULT_URL, StreamOptions } from '../types';
import { NameLine } from './NameLine';

type Props = DataSourcePluginOptionsEditorProps<StreamOptions>;

export function ConfigEditor({ options, onOptionsChange }: Props): React.JSX.Element {
  const jsonData = options.jsonData;
  const update = (patch: Partial<StreamOptions>) => onOptionsChange({ ...options, jsonData: { ...jsonData, ...patch } });

  return (
    <div>
      <InlineField
        label="WebSocket URL"
        labelWidth={20}
        tooltip="Telemetry server address as reachable from your browser (the plugin connects from the browser)."
      >
        <Input
          width={40}
          value={jsonData.url ?? ''}
          placeholder={DEFAULT_URL}
          onChange={(e: ChangeEvent<HTMLInputElement>) => update({ url: e.currentTarget.value })}
        />
      </InlineField>
      <InlineField label="Buffer size" labelWidth={20} tooltip="Raw samples kept per stream query (minimum 10).">
        <Input
          width={20}
          type="number"
          min={10}
          value={jsonData.bufferSize ?? DEFAULT_BUFFER_SIZE}
          onChange={(e: ChangeEvent<HTMLInputElement>) => update({ bufferSize: Number(e.currentTarget.value) })}
        />
      </InlineField>
      <NameLine />
    </div>
  );
}
