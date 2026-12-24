import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import type { DataFrame, PanelProps } from '@grafana/data';
import { NAME_LINE } from '../shared';
import { CorrelationOptions } from '../types';
import { CorrelationPanel } from './CorrelationPanel';

jest.mock('@grafana/ui', () => ({
  useTheme2: () => ({
    colors: {
      background: { primary: '#111217', secondary: '#181b1f' },
      text: { primary: '#ccccdc', secondary: '#8e8e9e' },
      border: { weak: '#2c3235', medium: '#3c4245' },
    },
  }),
}));

function makeFrame(): DataFrame {
  const n = 15;
  return {
    name: 'GPU telemetry',
    length: n,
    fields: [
      { name: 'time', type: 'time', values: Array.from({ length: n }, (_, i) => i * 1000), config: {} },
      { name: 'temp_c', type: 'number', values: Array.from({ length: n }, (_, i) => 55 + i), config: {} },
      { name: 'util_pct', type: 'number', values: Array.from({ length: n }, (_, i) => 10 + i * 5), config: {} },
      { name: 'power_w', type: 'number', values: Array.from({ length: n }, (_, i) => 25 + i * 9), config: {} },
      { name: 'fan_pct', type: 'number', values: Array.from({ length: n }, (_, i) => (i > 5 ? 100 : 0)), config: {} },
      { name: 'clock_mhz', type: 'number', values: Array.from({ length: n }, (_, i) => 300 + i * 100), config: {} },
    ],
  } as unknown as DataFrame;
}

function makeProps(overrides: Partial<PanelProps<CorrelationOptions>> = {}): PanelProps<CorrelationOptions> {
  return {
    id: 6,
    data: {
      state: 'Done' as PanelProps<CorrelationOptions>['data']['state'],
      series: [makeFrame()],
      timeRange: {} as PanelProps<CorrelationOptions>['data']['timeRange'],
    },
    timeRange: {} as PanelProps<CorrelationOptions>['data']['timeRange'],
    timeZone: 'browser',
    options: { includeSlope: true, showValues: true, highlightThreshold: 0.7 },
    onOptionsChange: jest.fn(),
    transparent: false,
    width: 600,
    height: 360,
    fieldConfig: { defaults: {}, overrides: [] },
    onFieldConfigChange: jest.fn(),
    replaceVariables: (v: string) => v,
    onChangeTimeRange: jest.fn(),
    renderCounter: 0,
    title: 'Correlation',
    eventBus: {} as PanelProps<CorrelationOptions>['eventBus'],
    ...overrides,
  };
}

describe('CorrelationPanel', () => {
  it('renders heatmap, allows cell inspection, and shows student name line', () => {
    render(<CorrelationPanel {...makeProps()} />);

    expect(screen.getByText(NAME_LINE)).toBeInTheDocument();
    expect(screen.getByTestId('correlation-heatmap')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('corr-cell-1-2'));
    expect(screen.getByTestId('corr-selection')).toHaveTextContent('r = 1.000');
  });

  it('handles empty and error states cleanly', () => {
    const { rerender } = render(
      <CorrelationPanel
        {...makeProps({
          data: {
            state: 'Done' as PanelProps<CorrelationOptions>['data']['state'],
            series: [],
            timeRange: {} as PanelProps<CorrelationOptions>['data']['timeRange'],
          },
        })}
      />
    );
    expect(screen.getByTestId('correlation-empty')).toBeInTheDocument();

    rerender(
      <CorrelationPanel
        {...makeProps({
          data: {
            state: 'Error' as PanelProps<CorrelationOptions>['data']['state'],
            series: [],
            error: { message: 'Failed' },
            timeRange: {} as PanelProps<CorrelationOptions>['data']['timeRange'],
          },
        })}
      />
    );
    expect(screen.getByTestId('correlation-error')).toHaveTextContent('Failed');
  });
});
