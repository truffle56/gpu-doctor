import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import type { DataFrame, PanelProps } from '@grafana/data';
import { LivePanel, STUDENT_NAME_LINE } from './LivePanel';
import { LivePanelOptions } from '../types';

jest.mock('@grafana/ui', () => ({
  useTheme2: () => ({
    spacing: (factor: number) => `${factor * 8}px`,
    colors: {
      background: { primary: '#111217', secondary: '#181b1f' },
      text: { primary: '#ccccdc', secondary: '#8e8e9e', disabled: '#555' },
      border: { weak: '#2c3235', medium: '#3c4245' },
      primary: { border: '#38bdf8' },
    },
    shadows: { z2: '0 2px 6px rgba(0,0,0,0.4)' },
    typography: {
      h4: { fontSize: '16px', fontWeight: 500 },
      body: { fontSize: '14px' },
    },
  }),
}));

function makeFrame(): DataFrame {
  return {
    name: 'GPU telemetry',
    length: 3,
    fields: [
      { name: 'time', type: 'time', values: [1000, 2000, 3000], config: {} },
      { name: 'temp_c', type: 'number', values: [60, 65, 70], config: { displayName: 'Temperature', unit: 'celsius' } },
      { name: 'power_w', type: 'number', values: [100, 120, 140], config: { displayName: 'Power', unit: 'watt' } },
      { name: 'fault_injected', type: 'number', values: [0, 0, 1], config: {} },
    ],
  } as unknown as DataFrame;
}

function makeProps(overrides: Partial<PanelProps<LivePanelOptions>> = {}): PanelProps<LivePanelOptions> {
  return {
    id: 1,
    data: {
      state: 'Done' as PanelProps<LivePanelOptions>['data']['state'],
      series: [makeFrame()],
      timeRange: {} as PanelProps<LivePanelOptions>['data']['timeRange'],
    },
    timeRange: {} as PanelProps<LivePanelOptions>['timeRange'],
    timeZone: 'browser',
    options: {
      subtitle: 'GPU Doctor — Live Telemetry',
      yAxisMode: 'raw',
      showThresholds: true,
      tempWarningC: 78,
      tempCriticalC: 88,
      showLegend: true,
      lineWidth: 2,
    },
    onOptionsChange: jest.fn(),
    transparent: false,
    width: 600,
    height: 320,
    fieldConfig: { defaults: {}, overrides: [] },
    onFieldConfigChange: jest.fn(),
    replaceVariables: (value: string) => value,
    onChangeTimeRange: jest.fn(),
    renderCounter: 0,
    title: 'GPU Doctor Live',
    eventBus: {} as PanelProps<LivePanelOptions>['eventBus'],
    ...overrides,
  };
}

describe('LivePanel', () => {
  it('renders the student name line, series, and threshold lines', () => {
    render(<LivePanel {...makeProps()} />);

    expect(screen.getByText(STUDENT_NAME_LINE)).toBeInTheDocument();
    expect(screen.getByTestId('series-temp_c')).toBeInTheDocument();
    expect(screen.getByTestId('series-power_w')).toBeInTheDocument();
    expect(screen.getByTestId('threshold-lines')).toBeInTheDocument();
  });

  it('toggles series visibility via the legend', () => {
    render(<LivePanel {...makeProps()} />);

    fireEvent.click(screen.getByTestId('legend-toggle-temp_c'));
    expect(screen.queryByTestId('series-temp_c')).not.toBeInTheDocument();
    expect(screen.getByTestId('series-power_w')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('legend-toggle-temp_c'));
    expect(screen.getByTestId('series-temp_c')).toBeInTheDocument();
  });

  it('renders empty and error states cleanly while keeping the name line', () => {
    const empty = makeProps({
      data: {
        state: 'Done' as PanelProps<LivePanelOptions>['data']['state'],
        series: [],
        timeRange: {} as PanelProps<LivePanelOptions>['data']['timeRange'],
      },
    });
    const { rerender } = render(<LivePanel {...empty} />);
    expect(screen.getByTestId('live-panel-empty')).toBeInTheDocument();
    expect(screen.getByText(STUDENT_NAME_LINE)).toBeInTheDocument();

    const errored = makeProps({
      data: {
        state: 'Error' as PanelProps<LivePanelOptions>['data']['state'],
        series: [],
        error: { message: 'Server unreachable' },
        timeRange: {} as PanelProps<LivePanelOptions>['data']['timeRange'],
      },
    });
    rerender(<LivePanel {...errored} />);
    expect(screen.getByTestId('live-panel-error')).toHaveTextContent('Server unreachable');
    expect(screen.getByText(STUDENT_NAME_LINE)).toBeInTheDocument();
  });
});
