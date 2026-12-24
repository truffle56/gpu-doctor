import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import type { DataFrame, PanelProps } from '@grafana/data';
import { NAME_LINE } from '../shared';
import { FaultLogOptions } from '../types';
import { FaultLogPanel } from './FaultLogPanel';

jest.mock('@grafana/ui', () => ({
  useTheme2: () => ({
    colors: {
      background: { primary: '#111217', secondary: '#181b1f' },
      text: { primary: '#ccccdc', secondary: '#8e8e9e' },
      border: { weak: '#2c3235', medium: '#3c4245' },
    },
  }),
}));

function makeFaultFrame(): DataFrame {
  const n = 20;
  return {
    name: 'GPU telemetry',
    length: n,
    fields: [
      { name: 'time', type: 'time', values: Array.from({ length: n }, (_, i) => 1_700_000_000_000 + i * 1000), config: {} },
      { name: 'temp_c', type: 'number', values: Array.from({ length: n }, () => 71), config: {} },
      { name: 'util_pct', type: 'number', values: Array.from({ length: n }, () => 85), config: {} },
      { name: 'power_w', type: 'number', values: Array.from({ length: n }, (_, i) => (i >= 10 ? 270 : 150)), config: {} },
      { name: 'fan_pct', type: 'number', values: Array.from({ length: n }, () => 103), config: {} },
      { name: 'clock_mhz', type: 'number', values: Array.from({ length: n }, () => 1860), config: {} },
      { name: 'fault_injected', type: 'number', values: Array.from({ length: n }, (_, i) => (i >= 10 ? 1 : 0)), config: {} },
    ],
  } as unknown as DataFrame;
}

function makeProps(overrides: Partial<PanelProps<FaultLogOptions>> = {}): PanelProps<FaultLogOptions> {
  return {
    id: 5,
    data: {
      state: 'Done' as PanelProps<FaultLogOptions>['data']['state'],
      series: [makeFaultFrame()],
      timeRange: {} as PanelProps<FaultLogOptions>['data']['timeRange'],
    },
    timeRange: {} as PanelProps<FaultLogOptions>['data']['timeRange'],
    timeZone: 'browser',
    options: { detectorFilter: 'all', minEpisodeSamples: 1, maxRows: 25 },
    onOptionsChange: jest.fn(),
    transparent: false,
    width: 600,
    height: 320,
    fieldConfig: { defaults: {}, overrides: [] },
    onFieldConfigChange: jest.fn(),
    replaceVariables: (v: string) => v,
    onChangeTimeRange: jest.fn(),
    renderCounter: 0,
    title: 'Fault Log',
    eventBus: {} as PanelProps<FaultLogOptions>['eventBus'],
    ...overrides,
  };
}

describe('FaultLogPanel', () => {
  it('renders swimlane timeline, injected & detected episodes, and student name line', () => {
    render(<FaultLogPanel {...makeProps()} />);

    expect(screen.getByText(NAME_LINE)).toBeInTheDocument();
    expect(screen.getByTestId('faultlog-timeline')).toBeInTheDocument();
    expect(screen.getByTestId('faultlog-table')).toBeInTheDocument();
    expect(screen.getByText('Injected fault (synthetic)')).toBeInTheDocument();
  });

  it('handles empty and error states cleanly', () => {
    const { rerender } = render(
      <FaultLogPanel
        {...makeProps({
          data: {
            state: 'Done' as PanelProps<FaultLogOptions>['data']['state'],
            series: [],
            timeRange: {} as PanelProps<FaultLogOptions>['data']['timeRange'],
          },
        })}
      />
    );
    expect(screen.getByTestId('faultlog-empty')).toBeInTheDocument();
    expect(screen.getByText(NAME_LINE)).toBeInTheDocument();

    rerender(
      <FaultLogPanel
        {...makeProps({
          data: {
            state: 'Error' as PanelProps<FaultLogOptions>['data']['state'],
            series: [],
            error: { message: 'Disconnected' },
            timeRange: {} as PanelProps<FaultLogOptions>['data']['timeRange'],
          },
        })}
      />
    );
    expect(screen.getByTestId('faultlog-error')).toHaveTextContent('Disconnected');
  });
});
