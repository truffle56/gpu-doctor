import React, { useMemo, useState } from 'react';
import { css } from '@emotion/css';
import { PanelProps } from '@grafana/data';
import { useTheme2 } from '@grafana/ui';
import { extractChartData, formatValue, latestValue } from '../data';
import { LivePanelOptions } from '../types';
import { LiveChart } from './LiveChart';

export const STUDENT_NAME_LINE = 'Developed by Muhammet Salih Coşkun, Fall 2026';

export const LivePanel: React.FC<PanelProps<LivePanelOptions>> = ({ data, options, width, height }) => {
  const theme = useTheme2();
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());
  const [zoomRange, setZoomRange] = useState<[number, number] | null>(null);

  const extracted = useMemo(() => extractChartData(data.series), [data.series]);
  const visibleSeries = useMemo(
    () => extracted.series.filter((s) => !hiddenIds.has(s.id)),
    [extracted.series, hiddenIds]
  );

  const toggleSeries = (id: string): void => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const errorMessage =
    data.error?.message ?? data.errors?.map((e) => e.message).filter(Boolean).join('; ') ?? null;

  const headerH = 26;
  const footerH = 20;
  const legendH =
    options.showLegend !== false && extracted.series.length > 0
      ? width < 680 || extracted.series.length >= 4
        ? 58
        : 32
      : 0;
  const chartH = Math.max(80, height - headerH - footerH - legendH - 22);
  const chartW = Math.max(120, width - 16);

  const containerClass = css`
    width: ${width}px;
    height: ${height}px;
    display: flex;
    flex-direction: column;
    padding: 8px;
    background: ${theme.colors.background.primary};
    color: ${theme.colors.text.primary};
    box-sizing: border-box;
    overflow: hidden;
    user-select: none;
  `;

  const headerClass = css`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: ${headerH}px;
    margin-bottom: 4px;
  `;

  const buttonClass = css`
    background: ${theme.colors.background.secondary};
    color: ${theme.colors.text.primary};
    border: 1px solid ${theme.colors.border.medium};
    border-radius: 4px;
    padding: 2px 8px;
    font-size: 11px;
    cursor: pointer;
    &:hover {
      border-color: ${theme.colors.primary.border};
    }
  `;

  const legendClass = css`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding-top: 4px;
    min-height: ${legendH}px;
    align-items: center;
  `;

  const centerBoxClass = css`
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    color: ${theme.colors.text.secondary};
    font-size: 13px;
    padding: 12px;
  `;

  return (
    <div className={containerClass} data-testid="gpudoctor-live-panel">
      <div className={headerClass}>
        <span style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {options.subtitle || 'GPU Doctor — Live Telemetry'}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {zoomRange && (
            <button type="button" className={buttonClass} onClick={() => setZoomRange(null)} data-testid="reset-zoom-btn">
              Reset zoom
            </button>
          )}
          <span style={{ fontSize: 11, color: theme.colors.text.secondary }}>
            {options.yAxisMode === 'normalized' ? '0–100% scale' : 'Raw scale'}
          </span>
        </div>
      </div>

      {errorMessage ? (
        <div className={centerBoxClass} role="alert" data-testid="live-panel-error">
          <strong style={{ color: '#EF4444', marginBottom: 4 }}>Telemetry error</strong>
          <span>{errorMessage}</span>
        </div>
      ) : extracted.timestamps.length === 0 ? (
        <div className={centerBoxClass} data-testid="live-panel-empty">
          <span>Waiting for GPU telemetry data…</span>
        </div>
      ) : visibleSeries.length === 0 ? (
        <div className={centerBoxClass} data-testid="live-panel-all-hidden">
          <span>All series hidden. Click a legend item below to show it.</span>
        </div>
      ) : (
        <LiveChart
          width={chartW}
          height={chartH}
          timestamps={extracted.timestamps}
          series={visibleSeries}
          injected={extracted.injected}
          yAxisMode={options.yAxisMode ?? 'raw'}
          showThresholds={options.showThresholds ?? true}
          tempWarningC={options.tempWarningC ?? 78}
          tempCriticalC={options.tempCriticalC ?? 88}
          lineWidth={options.lineWidth ?? 2}
          zoomRange={zoomRange}
          onZoomChange={setZoomRange}
        />
      )}

      {options.showLegend !== false && extracted.series.length > 0 && (
        <div className={legendClass} data-testid="live-panel-legend">
          {extracted.series.map((s) => {
            const hidden = hiddenIds.has(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => toggleSeries(s.id)}
                data-testid={`legend-toggle-${s.id}`}
                aria-pressed={!hidden}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '2px 7px',
                  borderRadius: 12,
                  fontSize: 11,
                  cursor: 'pointer',
                  background: theme.colors.background.secondary,
                  color: hidden ? theme.colors.text.disabled : theme.colors.text.primary,
                  border: `1px solid ${hidden ? theme.colors.border.weak : s.color}`,
                  opacity: hidden ? 0.55 : 1,
                }}
              >
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: s.color }} />
                <span>{s.label}</span>
                <strong>{formatValue(latestValue(s.values), s.unit)}</strong>
              </button>
            );
          })}
        </div>
      )}

      <div
        style={{
          marginTop: 'auto',
          paddingTop: 4,
          flexShrink: 0,
          fontSize: 11,
          color: theme.colors.text.secondary,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 6,
          alignItems: 'center',
        }}
      >
        <span>{STUDENT_NAME_LINE}</span>
        {extracted.timestamps.length > 0 && <span>Drag to zoom · double-click to reset</span>}
      </div>
    </div>
  );
};
