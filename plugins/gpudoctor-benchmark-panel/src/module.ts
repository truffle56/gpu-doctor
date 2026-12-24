import { PanelPlugin } from '@grafana/data';
import { BenchmarkPanel } from './components/BenchmarkPanel';
import { BenchmarkPanelOptions } from './types';

export const plugin = new PanelPlugin<BenchmarkPanelOptions>(BenchmarkPanel).setPanelOptions((builder) => {
  return builder
    .addRadio({
      path: 'viewMode',
      name: 'Table view',
      defaultValue: 'all',
      settings: {
        options: [
          { value: 'all', label: 'By fault + overall' },
          { value: 'overall', label: 'Overall summary only' },
        ],
      },
    })
    .addNumberInput({
      path: 'faultIntensity',
      name: 'Synthetic fault intensity (0.1–1.0)',
      defaultValue: 1.0,
      settings: { min: 0.1, max: 1.0, step: 0.1 },
    })
    .addNumberInput({
      path: 'onsetCount',
      name: 'Seeded onsets per fault',
      defaultValue: 10,
      settings: { min: 1, max: 20, step: 1 },
    })
    .addNumberInput({
      path: 'seed',
      name: 'PRNG seed',
      defaultValue: 2026,
      settings: { min: 1, max: 999999, step: 1 },
    });
});
