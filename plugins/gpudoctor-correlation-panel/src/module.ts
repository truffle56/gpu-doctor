import { PanelPlugin } from '@grafana/data';
import { CorrelationPanel } from './components/CorrelationPanel';
import { CorrelationOptions } from './types';

export const plugin = new PanelPlugin<CorrelationOptions>(CorrelationPanel).setPanelOptions((builder) => {
  return builder
    .addBooleanSwitch({
      path: 'includeSlope',
      name: 'Include 30 s temp slope',
      description: 'Show 6×6 matrix with temp_slope_30s or 5×5 raw sensors',
      defaultValue: true,
    })
    .addBooleanSwitch({
      path: 'showValues',
      name: 'Show r values in cells',
      defaultValue: true,
    })
    .addNumberInput({
      path: 'highlightThreshold',
      name: 'Strong coupling highlight (|r|)',
      defaultValue: 0.7,
      settings: { min: 0.3, max: 0.99, step: 0.05 },
    });
});
