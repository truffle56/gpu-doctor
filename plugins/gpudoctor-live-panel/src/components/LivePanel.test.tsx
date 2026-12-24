import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import type { PanelProps } from '@grafana/data';
import { LivePanel, STUDENT_NAME_LINE } from './LivePanel';
import { LivePanelOptions } from '../types';

jest.mock('@grafana/ui', () => ({
  useTheme2: () => ({
    spacing: (factor: number) => `${factor * 8}px`,
    colors: {
      background: { primary: '#111217' },
      text: { primary: '#ccccdc', secondary: '#8e8e9e' },
    },
    typography: {
      h4: { fontSize: '16px', fontWeight: 500 },
      body: { fontSize: '14px' },
    },
  }),
}));

function makeProps(overrides: Partial<PanelProps<LivePanelOptions>> = {}): PanelProps<LivePanelOptions> {
  return {
    id: 1,
    data: {
      state: 'Done' as PanelProps<LivePanelOptions>['data']['state'],
      series: [],
      timeRange: {} as PanelProps<LivePanelOptions>['data']['timeRange'],
    },
    timeRange: {} as PanelProps<LivePanelOptions>['timeRange'],
    timeZone: 'browser',
    options: { subtitle: 'GPU Doctor — Live Telemetry' },
    onOptionsChange: jest.fn(),
    transparent: false,
    width: 400,
    height: 240,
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
  it('renders the required student name line', () => {
    render(<LivePanel {...makeProps()} />);

    expect(screen.getByText(STUDENT_NAME_LINE)).toBeInTheDocument();
    expect(screen.getByText('GPU Doctor — Live Telemetry')).toBeInTheDocument();
  });

  it('uses the configured subtitle option', () => {
    render(<LivePanel {...makeProps({ options: { subtitle: 'RTX 2070 Monitor' } })} />);

    expect(screen.getByText('RTX 2070 Monitor')).toBeInTheDocument();
    expect(screen.getByText(STUDENT_NAME_LINE)).toBeInTheDocument();
  });
});
