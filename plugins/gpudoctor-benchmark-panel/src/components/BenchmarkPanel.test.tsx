import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import type { DataFrame, PanelProps } from '@grafana/data';
import { NAME_LINE } from '../shared';
import { BenchmarkPanelOptions } from '../types';
import { BenchmarkPanel } from './BenchmarkPanel';

jest.mock('@grafana/ui', () => ({
  useTheme2: () => ({
    colors: {
      background: { primary: '#111217', secondary: '#181b1f' },
      text: { primary: '#ccccdc', secondary: '#8e8e9e' },
      border: { weak: '#2c3235', medium: '#3c4245' },
    },
  }),
}));

function makeHistoryFrame(n: number): DataFrame {
  return {
    name: 'GPU telemetry',
    length: n,
    fields: [
      { name: 'time', type: 'time', values: Array.from({ length: n }, (_, i) => 1_700_000_000_000 + i * 1000), config: {} },
      { name: 'temp_c', type: 'number', values: Array.from({ length: n }, (_, i) => (i > n / 2 ? 72 : 56)), config: {} },
      { name: 'util_pct', type: 'number', values: Array.from({ length: n }, (_, i) => (i > n / 2 ? 86 : 14)), config: {} },
      { name: 'power_w', type: 'number', values: Array.from({ length: n }, (_, i) => (i > n / 2 ? 150 : 26)), config: {} },
      { name: 'fan_pct', type: 'number', values: Array.from({ length: n }, (_, i) => (i > n / 2 ? 103 : 0)), config: {} },
      { name: 'clock_mhz', type: 'number', values: Array.from({ length: n }, (_, i) => (i > n / 2 ? 1860 : 300)), config: {} },
    ],
  } as unknown as DataFrame;
}

function makeProps(overrides: Partial<PanelProps<BenchmarkPanelOptions>> = {}): PanelProps<BenchmarkPanelOptions> {
  return {
    id: 4,
    data: {
      state: 'Done' as PanelProps<BenchmarkPanelOptions>['data']['state'],
      series: [makeHistoryFrame(160)],
      timeRange: {} as PanelProps<BenchmarkPanelOptions>['data']['timeRange'],
    },
    timeRange: {} as PanelProps<BenchmarkPanelOptions>['data']['timeRange'],
    timeZone: 'browser',
    options: {
      viewMode: 'all',
      faultIntensity: 1.0,
      onsetCount: 2,
      seed: 2026,
    },
    onOptionsChange: jest.fn(),
    transparent: false,
    width: 760,
    height: 440,
    fieldConfig: { defaults: {}, overrides: [] },
    onFieldConfigChange: jest.fn(),
    replaceVariables: (value: string) => value,
    onChangeTimeRange: jest.fn(),
    renderCounter: 0,
    title: 'GPU Doctor Benchmark',
    eventBus: {} as PanelProps<BenchmarkPanelOptions>['eventBus'],
    ...overrides,
  };
}

describe('BenchmarkPanel', () => {
  it('renders pre-computed comparison table, buttons, and student name line', () => {
    render(<BenchmarkPanel {...makeProps()} />);

    expect(screen.getByText(NAME_LINE)).toBeInTheDocument();
    expect(screen.getByTestId('benchmark-table')).toBeInTheDocument();
    expect(screen.getByTestId('benchmark-run-btn')).toBeInTheDocument();
    expect(screen.getByTestId('benchmark-export-btn')).toBeInTheDocument();
  });

  it('runs live benchmark against queried history DataFrame when Run button is clicked', () => {
    render(<BenchmarkPanel {...makeProps()} />);

    fireEvent.click(screen.getByTestId('benchmark-run-btn'));
    expect(screen.getByTestId('benchmark-source-label')).toHaveTextContent('Live run (160 samples');
  });

  it('shows a helpful warning if Run is clicked with too few samples', () => {
    render(
      <BenchmarkPanel
        {...makeProps({
          data: {
            state: 'Done' as PanelProps<BenchmarkPanelOptions>['data']['state'],
            series: [makeHistoryFrame(20)],
            timeRange: {} as PanelProps<BenchmarkPanelOptions>['data']['timeRange'],
          },
        })}
      />
    );

    fireEvent.click(screen.getByTestId('benchmark-run-btn'));
    expect(screen.getByTestId('benchmark-run-error')).toHaveTextContent('Need at least 120 samples');
  });
});
