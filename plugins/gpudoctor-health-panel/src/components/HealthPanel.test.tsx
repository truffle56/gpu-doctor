import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import type { DataFrame, PanelProps } from '@grafana/data';
import { HealthPanel, STUDENT_NAME_LINE } from './HealthPanel';
import { HealthPanelOptions } from '../types';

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
    length: 3,
    fields: [
      { name: 'time', type: 'time', values: [1000, 2000, 3000], config: {} },
      { name: 'temp_c', type: 'number', values: [60, 68, 72], config: {} },
      { name: 'util_pct', type: 'number', values: [40, 80, 85], config: {} },
      { name: 'power_w', type: 'number', values: [90, 145, 155], config: {} },
      { name: 'fan_pct', type: 'number', values: [50, 105, 111], config: {} },
      { name: 'clock_mhz', type: 'number', values: [1500, 1850, 1890], config: {} },
      { name: 'throttle_reasons', type: 'number', values: [0x1, 0x4, 0x4c], config: {} },
    ],
  } as unknown as DataFrame;
}

function makeProps(overrides: Partial<PanelProps<HealthPanelOptions>> = {}): PanelProps<HealthPanelOptions> {
  return {
    id: 2,
    data: {
      state: 'Done' as PanelProps<HealthPanelOptions>['data']['state'],
      series: [makeFrame()],
      timeRange: {} as PanelProps<HealthPanelOptions>['data']['timeRange'],
    },
    timeRange: {} as PanelProps<HealthPanelOptions>['data']['timeRange'],
    timeZone: 'browser',
    options: {
      displayMode: 'full',
      tempWarningC: 78,
      tempCriticalC: 90,
      powerWarningW: 180,
      showFormula: true,
    },
    onOptionsChange: jest.fn(),
    transparent: false,
    width: 640,
    height: 360,
    fieldConfig: { defaults: {}, overrides: [] },
    onFieldConfigChange: jest.fn(),
    replaceVariables: (value: string) => value,
    onChangeTimeRange: jest.fn(),
    renderCounter: 0,
    title: 'GPU Doctor Health',
    eventBus: {} as PanelProps<HealthPanelOptions>['eventBus'],
    ...overrides,
  };
}

describe('HealthPanel', () => {
  it('renders gauge, decoded throttle reasons, sensor cards, formula, and name line', () => {
    render(<HealthPanel {...makeProps()} />);

    expect(screen.getByText(STUDENT_NAME_LINE)).toBeInTheDocument();
    expect(screen.getByTestId('health-gauge')).toBeInTheDocument();
    expect(screen.getByTestId('throttle-hex')).toHaveTextContent('0x4C');
    expect(screen.getByTestId('health-formula')).toBeInTheDocument();
    expect(screen.getByTestId('sensor-card-fan_pct')).toHaveTextContent('111%');
  });

  it('expands sensor details when a sensor card is clicked', () => {
    render(<HealthPanel {...makeProps()} />);

    expect(screen.queryByTestId('sensor-detail')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sensor-card-temp_c'));
    expect(screen.getByTestId('sensor-detail')).toHaveTextContent('Temperature');
    expect(screen.getByTestId('sensor-detail')).toHaveTextContent('72.0°C');

    fireEvent.click(screen.getByTestId('sensor-card-temp_c'));
    expect(screen.queryByTestId('sensor-detail')).not.toBeInTheDocument();
  });

  it('hides formula in compact mode and handles empty/error states', () => {
    const { rerender } = render(
      <HealthPanel {...makeProps({ options: { displayMode: 'compact', tempWarningC: 78, tempCriticalC: 90, powerWarningW: 180, showFormula: true } })} />
    );
    expect(screen.queryByTestId('health-formula')).not.toBeInTheDocument();

    rerender(
      <HealthPanel
        {...makeProps({
          data: {
            state: 'Error' as PanelProps<HealthPanelOptions>['data']['state'],
            series: [],
            error: { message: 'Socket closed' },
            timeRange: {} as PanelProps<HealthPanelOptions>['data']['timeRange'],
          },
        })}
      />
    );
    expect(screen.getByTestId('health-panel-error')).toHaveTextContent('Socket closed');
    expect(screen.getByText(STUDENT_NAME_LINE)).toBeInTheDocument();
  });
});
