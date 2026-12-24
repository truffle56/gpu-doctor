import { PanelPlugin } from '@grafana/data';
import { HealthPanel } from './components/HealthPanel';
import { HealthPanelOptions } from './types';

export const plugin = new PanelPlugin<HealthPanelOptions>(HealthPanel).setPanelOptions((builder) => {
  return builder
    .addRadio({
      path: 'displayMode',
      name: 'Display mode',
      description: 'Full shows formula breakdown and notes; compact fits smaller tiles',
      defaultValue: 'full',
      settings: {
        options: [
          { value: 'full', label: 'Full' },
          { value: 'compact', label: 'Compact' },
        ],
      },
    })
    .addNumberInput({
      path: 'tempWarningC',
      name: 'Temperature warning (°C)',
      defaultValue: 78,
      settings: { min: 40, max: 105, step: 1 },
    })
    .addNumberInput({
      path: 'tempCriticalC',
      name: 'Temperature critical (°C)',
      defaultValue: 90,
      settings: { min: 55, max: 115, step: 1 },
    })
    .addNumberInput({
      path: 'powerWarningW',
      name: 'Power warning (W)',
      defaultValue: 180,
      settings: { min: 50, max: 300, step: 5 },
    })
    .addBooleanSwitch({
      path: 'showFormula',
      name: 'Show score formula',
      description: 'Display the live score breakdown in full mode',
      defaultValue: true,
      showIf: (opts) => opts.displayMode !== 'compact',
    });
});
