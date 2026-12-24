import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import type { DataFrame, PanelProps } from '@grafana/data';
import { NAME_LINE } from '../shared';
import { EfficiencyOptions } from '../types';
import { EfficiencyPanel } from './EfficiencyPanel';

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
  return {
    name: 'GPU telemetry',
    length: 5,
    fields: [
      { name: 'time', type: 'time', values: [1, 2, 3, 4, 5], config: {} },
      { name: 'util_pct', type: 'number', values: [5, 25, 50, 75, 95], config: {} },
      { name: 'power_w', type: 'number', values: [20, 50, 90, 130, 160], config: {} },
      { name: 'temp_c', type: 'number', values: [55, 60, 68, 72, 74], config: {} },
    ],
  } as unknown as DataFrame;
}

function makeProps(overrides: Partial<PanelProps<EfficiencyOptions>> = {}): PanelProps<EfficiencyOptions> {
  return {
    id: 7,
    data: {
      state: 'Done' as PanelProps<EfficiencyOptions>['data']['state'],
      series: [makeFrame()],
      timeRange: {} as PanelProps<EfficiencyOptions>['data']['timeRange'],
    },
    timeRange: {} as PanelProps<EfficiencyOptions>['data']['timeRange'],
    timeZone: 'browser',
    options: { showTrendLine: true, colorBy: 'temperature', pointRadius: 3.5 },
    onOptionsChange: jest.fn(),
    transparent: false,
    width: 600,
    height: 320,
    fieldConfig: { defaults: {}, overrides: [] },
    onFieldConfigChange: jest.fn(),
    replaceVariables: (v: string) => v,
    onChangeTimeRange: jest.fn(),
    renderCounter: 0,
    title: 'Efficiency',
    eventBus: {} as PanelProps<EfficiencyOptions>['eventBus'],
    ...overrides,
  };
}

describe('EfficiencyPanel', () => {
  it('renders scatter plot, OLS trend line, R² summary, and student name line', () => {
    render(<EfficiencyPanel {...makeProps()} />);

    expect(screen.getByText(NAME_LINE)).toBeInTheDocument();
    expect(screen.getByTestId('efficiency-scatter')).toBeInTheDocument();
    expect(screen.getByTestId('efficiency-trendline')).toBeInTheDocument();
    expect(screen.getByTestId('efficiency-summary')).toHaveTextContent('R²=1.00');
  });

  it('handles empty and error states cleanly', () => {
    const { rerender } = render(
      <EfficiencyPanel
        {...makeProps({
          data: {
            state: 'Done' as PanelProps<EfficiencyOptions>['data']['state'],
            series: [],
            timeRange: {} as PanelProps<EfficiencyOptions>['data']['timeRange'],
          },
        })}
      />
    );
    expect(screen.getByTestId('efficiency-empty')).toBeInTheDocument();

    rerender(
      <EfficiencyPanel
        {...makeProps({
          data: {
            state: 'Error' as PanelProps<EfficiencyOptions>['data']['state'],
            series: [],
            error: { message: 'No data' },
            timeRange: {} as PanelProps<EfficiencyOptions>['data']['timeRange'],
          },
        })}
      />
    );
    expect(screen.getByTestId('efficiency-error')).toHaveTextContent('No data');
  });
});
