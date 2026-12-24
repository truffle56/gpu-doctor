import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import type { DataFrame, PanelProps } from '@grafana/data';
import { NAME_LINE } from '../shared';
import { AiPanelOptions } from '../types';
import { AiPanel } from './AiPanel';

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
  const n = 35;
  return {
    name: 'GPU telemetry',
    length: n,
    fields: [
      { name: 'time', type: 'time', values: Array.from({ length: n }, (_, i) => 1_700_000_000_000 + i * 1000), config: {} },
      { name: 'temp_c', type: 'number', values: Array.from({ length: n }, () => 71), config: {} },
      { name: 'util_pct', type: 'number', values: Array.from({ length: n }, () => 85), config: {} },
      { name: 'power_w', type: 'number', values: Array.from({ length: n }, (_, i) => (i === n - 1 ? 260 : 150)), config: {} },
      { name: 'fan_pct', type: 'number', values: Array.from({ length: n }, () => 103), config: {} },
      { name: 'clock_mhz', type: 'number', values: Array.from({ length: n }, () => 1860), config: {} },
    ],
  } as unknown as DataFrame;
}

function makeProps(overrides: Partial<PanelProps<AiPanelOptions>> = {}): PanelProps<AiPanelOptions> {
  return {
    id: 3,
    data: {
      state: 'Done' as PanelProps<AiPanelOptions>['data']['state'],
      series: [makeFrame()],
      timeRange: {} as PanelProps<AiPanelOptions>['data']['timeRange'],
    },
    timeRange: {} as PanelProps<AiPanelOptions>['data']['timeRange'],
    timeZone: 'browser',
    options: {
      retrainEpochs: 20,
      learningRate: 0.01,
      showLossCurve: true,
      showPerSensorErrors: true,
    },
    onOptionsChange: jest.fn(),
    transparent: false,
    width: 640,
    height: 440,
    fieldConfig: { defaults: {}, overrides: [] },
    onFieldConfigChange: jest.fn(),
    replaceVariables: (value: string) => value,
    onChangeTimeRange: jest.fn(),
    renderCounter: 0,
    title: 'GPU Doctor AI',
    eventBus: {} as PanelProps<AiPanelOptions>['eventBus'],
    ...overrides,
  };
}

describe('AiPanel', () => {
  it('renders anomaly score, threshold slider, per-sensor errors, loss curve, and student name line', () => {
    render(<AiPanel {...makeProps()} />);

    expect(screen.getByText(NAME_LINE)).toBeInTheDocument();
    expect(screen.getByTestId('ai-score-chart')).toBeInTheDocument();
    expect(screen.getByTestId('ai-sensor-errors')).toBeInTheDocument();
    expect(screen.getByTestId('ai-loss-curve')).toBeInTheDocument();
    expect(screen.getByTestId('ai-retrain-btn')).toBeEnabled();
  });

  it('updates anomaly status when threshold slider is lowered', () => {
    render(<AiPanel {...makeProps()} />);

    const slider = screen.getByTestId('ai-threshold-slider');
    fireEvent.change(slider, { target: { value: '0.001' } });
    expect(screen.getByTestId('ai-status-badge')).toHaveTextContent('Anomaly');
    expect(screen.getByTestId('ai-threshold-value')).toHaveTextContent('0.001');
  });

  it('renders empty and error states while keeping student name line', () => {
    const { rerender } = render(
      <AiPanel
        {...makeProps({
          data: {
            state: 'Done' as PanelProps<AiPanelOptions>['data']['state'],
            series: [],
            timeRange: {} as PanelProps<AiPanelOptions>['data']['timeRange'],
          },
        })}
      />
    );
    expect(screen.getByTestId('ai-panel-empty')).toBeInTheDocument();
    expect(screen.getByText(NAME_LINE)).toBeInTheDocument();

    rerender(
      <AiPanel
        {...makeProps({
          data: {
            state: 'Error' as PanelProps<AiPanelOptions>['data']['state'],
            series: [],
            error: { message: 'Stream down' },
            timeRange: {} as PanelProps<AiPanelOptions>['data']['timeRange'],
          },
        })}
      />
    );
    expect(screen.getByTestId('ai-panel-error')).toHaveTextContent('Stream down');
    expect(screen.getByText(NAME_LINE)).toBeInTheDocument();
  });
});
