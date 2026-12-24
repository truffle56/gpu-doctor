import { PanelPlugin } from '@grafana/data';
import { LivePanel } from './components/LivePanel';
import { LivePanelOptions } from './types';

export const plugin = new PanelPlugin<LivePanelOptions>(LivePanel).setPanelOptions((builder) => {
  return builder.addTextInput({
    path: 'subtitle',
    name: 'Subtitle',
    description: 'Optional subtitle shown under the panel heading',
    defaultValue: 'GPU Doctor — Live Telemetry',
  });
});
