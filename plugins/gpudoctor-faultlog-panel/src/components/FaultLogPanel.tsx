import React, { useMemo } from 'react';
import { css } from '@emotion/css';
import { PanelProps } from '@grafana/data';
import { useTheme2 } from '@grafana/ui';
import { buildFaultTimeline, extractSamplesAndInjected, formatClock } from '../events';
import { NAME_LINE } from '../shared';
import { FaultLogOptions } from '../types';

export const FaultLogPanel: React.FC<PanelProps<FaultLogOptions>> = ({ data, options, width, height }) => {
  const theme = useTheme2();
  const { samples, injected } = useMemo(() => extractSamplesAndInjected(data.series), [data.series]);
  const timeline = useMemo(
    () => buildFaultTimeline(samples, injected, options.detectorFilter ?? 'all', options.minEpisodeSamples ?? 1),
    [samples, injected, options.detectorFilter, options.minEpisodeSamples]
  );

  const errorMessage =
    data.error?.message ?? data.errors?.map((e) => e.message).filter(Boolean).join('; ') ?? null;

  const containerClass = css`
    width: ${width}px;
    height: ${height}px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    background: ${theme.colors.background.primary};
    color: ${theme.colors.text.primary};
    box-sizing: border-box;
    overflow: auto;
  `;

  const tableClass = css`
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
    th,
    td {
      padding: 4px 6px;
      text-align: left;
      border-bottom: 1px solid ${theme.colors.border.weak};
      white-space: nowrap;
    }
    th {
      color: ${theme.colors.text.secondary};
      font-weight: 600;
    }
  `;

  const centerClass = css`
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    color: ${theme.colors.text.secondary};
    font-size: 13px;
    text-align: center;
  `;

  const svgW = Math.max(180, width - 24);
  const labelW = 128;
  const plotW = Math.max(60, svgW - labelW - 12);
  const rowH = 22;
  const svgH = Math.max(44, timeline.lanes.length * rowH + 18);
  const span = Math.max(1, timeline.tMax - timeline.tMin);
  const maxRows = Math.max(5, Math.floor(options.maxRows ?? 25));

  return (
    <div className={containerClass} data-testid="gpudoctor-faultlog-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
        <strong>Fault & Anomaly Event Timeline</strong>
        <span style={{ color: theme.colors.text.secondary }}>
          {timeline.events.length} episode{timeline.events.length === 1 ? '' : 's'} ({samples.length} samples)
        </span>
      </div>

      {errorMessage ? (
        <div className={centerClass} role="alert" data-testid="faultlog-error">
          <strong style={{ color: '#EF4444', marginBottom: 4 }}>Telemetry error</strong>
          <span>{errorMessage}</span>
        </div>
      ) : samples.length === 0 ? (
        <div className={centerClass} data-testid="faultlog-empty">
          <span>Waiting for GPU telemetry data…</span>
        </div>
      ) : (
        <>
          <svg width={svgW} height={svgH} style={{ display: 'block', flexShrink: 0 }} data-testid="faultlog-timeline">
            {timeline.lanes.map((lane, idx) => {
              const y = idx * rowH + 4;
              return (
                <g key={lane.key}>
                  <text x={0} y={y + 12} fontSize={10} fill={theme.colors.text.secondary}>
                    {lane.label}
                  </text>
                  <rect
                    x={labelW}
                    y={y + 2}
                    width={plotW}
                    height={14}
                    rx={3}
                    fill={theme.colors.background.secondary}
                    stroke={theme.colors.border.weak}
                  />
                  {lane.events.map((ev) => {
                    const x1 = labelW + ((ev.startTime - timeline.tMin) / span) * plotW;
                    const x2 = labelW + ((ev.endTime - timeline.tMin) / span) * plotW;
                    return (
                      <rect
                        key={ev.id}
                        x={x1}
                        y={y + 3}
                        width={Math.max(3, x2 - x1)}
                        height={12}
                        rx={2}
                        fill={lane.color}
                      />
                    );
                  })}
                </g>
              );
            })}
            <text x={labelW} y={svgH - 2} fontSize={9} fill={theme.colors.text.secondary}>
              {formatClock(timeline.tMin)}
            </text>
            <text x={labelW + plotW} y={svgH - 2} textAnchor="end" fontSize={9} fill={theme.colors.text.secondary}>
              {formatClock(timeline.tMax)}
            </text>
          </svg>

          {timeline.events.length === 0 ? (
            <div style={{ fontSize: 12, color: theme.colors.text.secondary }} data-testid="faultlog-no-events">
              No injected faults or detector triggers in the current window.
            </div>
          ) : (
            <div style={{ flex: 1, overflow: 'auto' }}>
              <table className={tableClass} data-testid="faultlog-table">
                <thead>
                  <tr>
                    <th>Start</th>
                    <th>Type</th>
                    <th>Source</th>
                    <th>Duration</th>
                    <th>Samples</th>
                    <th>Peak score</th>
                  </tr>
                </thead>
                <tbody>
                  {timeline.events.slice(0, maxRows).map((ev) => (
                    <tr key={ev.id}>
                      <td>{formatClock(ev.startTime)}</td>
                      <td>
                        <span style={{ color: ev.color, fontWeight: 600 }}>
                          {ev.kind === 'injected' ? 'Injected' : 'Detected'}
                        </span>
                      </td>
                      <td>{ev.source}</td>
                      <td>{ev.durationSec.toFixed(1)}s</td>
                      <td>{ev.sampleCount}</td>
                      <td>{ev.peakScore !== null ? ev.peakScore.toFixed(3) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <div style={{ marginTop: 'auto', paddingTop: 2, fontSize: 11, color: theme.colors.text.secondary }}>
        {NAME_LINE}
      </div>
    </div>
  );
};
