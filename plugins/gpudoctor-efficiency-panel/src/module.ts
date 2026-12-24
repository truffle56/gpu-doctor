import { PanelPlugin } from '@grafana/data';
import { EfficiencyPanel } from './components/EfficiencyPanel';
import { EfficiencyOptions } from './types';

export const plugin = new PanelPlugin<EfficiencyOptions>(EfficiencyPanel).setPanelOptions((builder) => {
  return builder
    .addBooleanSwitch({
      path: 'showTrendLine',
      name: 'Show linear trend line (OLS)',
      defaultValue: true,
    })
    .addRadio({
      path: 'colorBy',
      name: 'Color points by',
      defaultValue: 'temperature',
      settings: {
        options: [
          { value: 'temperature', label: 'Temperature (°C)' },
          { value: 'fault', label: 'Fault status' },
        ],
      },
    })
    .addNumberInput({
      path: 'pointRadius',
      name: 'Point radius (px)',
      defaultValue: 3.5,
      settings: { min: 2, max: 6, step: 0.5 },
    });
});
