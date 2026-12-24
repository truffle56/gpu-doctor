import { PanelPlugin } from '@grafana/data';
import { LivePanel } from './components/LivePanel';
import { LivePanelOptions } from './types';

export const plugin = new PanelPlugin<LivePanelOptions>(LivePanel).setPanelOptions((builder) => {
  return builder
    .addTextInput({
      path: 'subtitle',
      name: 'Subtitle',
      description: 'Heading shown at the top of the panel',
      defaultValue: 'GPU Doctor — Live Telemetry',
    })
    .addRadio({
      path: 'yAxisMode',
      name: 'Y-axis scale',
      description: 'Raw values or per-series 0–100% normalization for comparing different units',
      defaultValue: 'raw',
      settings: {
        options: [
          { value: 'raw', label: 'Raw values' },
          { value: 'normalized', label: 'Normalized (0–100%)' },
        ],
      },
    })
    .addBooleanSwitch({
      path: 'showThresholds',
      name: 'Show threshold lines',
      description: 'Draw horizontal warning and critical temperature threshold lines (raw mode)',
      defaultValue: true,
    })
    .addNumberInput({
      path: 'tempWarningC',
      name: 'Warning threshold (°C)',
      defaultValue: 78,
      settings: { min: 40, max: 110, step: 1 },
      showIf: (opts) => opts.showThresholds && opts.yAxisMode !== 'normalized',
    })
    .addNumberInput({
      path: 'tempCriticalC',
      name: 'Critical threshold (°C)',
      defaultValue: 88,
      settings: { min: 50, max: 115, step: 1 },
      showIf: (opts) => opts.showThresholds && opts.yAxisMode !== 'normalized',
    })
    .addBooleanSwitch({
      path: 'showLegend',
      name: 'Show interactive legend',
      description: 'Allow toggling series visibility from the legend',
      defaultValue: true,
    })
    .addNumberInput({
      path: 'lineWidth',
      name: 'Line width (px)',
      defaultValue: 2,
      settings: { min: 1, max: 5, step: 0.5 },
    });
});
