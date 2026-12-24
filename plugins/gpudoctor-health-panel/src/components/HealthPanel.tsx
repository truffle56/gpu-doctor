import React, { useMemo, useState } from 'react';
import { css } from '@emotion/css';
import { PanelProps } from '@grafana/data';
import { useTheme2 } from '@grafana/ui';
import {
  computeHealthScore,
  decodeThrottleReasons,
  extractHealthSnapshot,
  formatHexMask,
  formatSensorValue,
} from '../health';
import { HealthPanelOptions, SensorStats } from '../types';
import { HealthGauge } from './HealthGauge';

export const STUDENT_NAME_LINE = 'Developed by Muhammet Salih Coşkun, Fall 2026';

const Sparkline: React.FC<{ values: readonly number[]; color: string }> = ({ values, color }) => {
  if (values.length < 2) {
    return null;
  }
  const w = 120;
  const h = 28;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = Math.max(1e-6, hi - lo);
  const pts = values
    .map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - lo) / span) * (h - 6)).toFixed(1)}`)
    .join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline fill="none" stroke={color} strokeWidth={1.75} points={pts} />
    </svg>
  );
};

export const HealthPanel: React.FC<PanelProps<HealthPanelOptions>> = ({ data, options, width, height }) => {
  const theme = useTheme2();
  const [selectedSensorId, setSelectedSensorId] = useState<string | null>(null);

  const snapshot = useMemo(() => extractHealthSnapshot(data.series), [data.series]);
  const compact = options.displayMode === 'compact' || height < 230;

  const tempSensor = snapshot.sensors.find((s) => s.id === 'temp_c');
  const powerSensor = snapshot.sensors.find((s) => s.id === 'power_w');
  const assessment = useMemo(
    () =>
      computeHealthScore(tempSensor?.current ?? null, powerSensor?.current ?? null, snapshot.throttleMask, {
        tempWarningC: options.tempWarningC ?? 78,
        tempCriticalC: options.tempCriticalC ?? 90,
        powerWarningW: options.powerWarningW ?? 180,
      }),
    [tempSensor, powerSensor, snapshot.throttleMask, options.tempWarningC, options.tempCriticalC, options.powerWarningW]
  );

  const throttleFlags = useMemo(() => decodeThrottleReasons(snapshot.throttleMask), [snapshot.throttleMask]);
  const selectedSensor: SensorStats | null =
    snapshot.sensors.find((s) => s.id === selectedSensorId) ?? null;

  const errorMessage =
    data.error?.message ?? data.errors?.map((e) => e.message).filter(Boolean).join('; ') ?? null;

  const containerClass = css`
    width: ${width}px;
    height: ${height}px;
    display: flex;
    flex-direction: column;
    gap: ${compact ? '6px' : '10px'};
    padding: ${compact ? '8px' : '12px'};
    background: ${theme.colors.background.primary};
    color: ${theme.colors.text.primary};
    box-sizing: border-box;
    overflow: auto;
  `;

  const cardGridClass = css`
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(${compact ? '88px' : '108px'}, 1fr));
    gap: 6px;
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
  `;

  return (
    <div className={containerClass} data-testid="gpudoctor-health-panel" data-mode={compact ? 'compact' : 'full'}>
      {errorMessage ? (
        <div className={centerBoxClass} role="alert" data-testid="health-panel-error">
          <strong style={{ color: '#EF4444', marginBottom: 4 }}>Telemetry error</strong>
          <span>{errorMessage}</span>
        </div>
      ) : !snapshot.hasData ? (
        <div className={centerBoxClass} data-testid="health-panel-empty">
          <span>Waiting for GPU health telemetry…</span>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: compact ? 10 : 16 }}>
            <HealthGauge assessment={assessment} compact={compact} />

            <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, fontSize: 12 }}>Throttle reasons</span>
                <code
                  data-testid="throttle-hex"
                  style={{
                    fontSize: 11,
                    padding: '1px 6px',
                    borderRadius: 4,
                    background: theme.colors.background.secondary,
                    border: `1px solid ${theme.colors.border.weak}`,
                  }}
                >
                  {formatHexMask(snapshot.throttleMask)}
                </code>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }} data-testid="throttle-flags">
                {throttleFlags.length === 0 ? (
                  <span style={{ fontSize: 11, color: theme.colors.text.secondary }}>No active flags</span>
                ) : (
                  throttleFlags.map((flag) => (
                    <span
                      key={flag.hex}
                      style={{
                        fontSize: 11,
                        padding: '2px 7px',
                        borderRadius: 10,
                        background:
                          flag.severity === 'warning' ? 'rgba(245, 158, 11, 0.16)' : theme.colors.background.secondary,
                        color: flag.severity === 'warning' ? '#F59E0B' : theme.colors.text.primary,
                        border: `1px solid ${flag.severity === 'warning' ? '#F59E0B' : theme.colors.border.medium}`,
                      }}
                    >
                      {flag.hex} {flag.label}
                    </span>
                  ))
                )}
              </div>

              {!compact && (
                <div style={{ fontSize: 11, color: theme.colors.text.secondary }}>
                  0x4 and 0x4C occur in normal gaming; flags alone are not anomaly or fault labels.
                </div>
              )}

              {!compact && options.showFormula !== false && (
                <div
                  data-testid="health-formula"
                  style={{
                    fontSize: 11,
                    color: theme.colors.text.secondary,
                    background: theme.colors.background.secondary,
                    padding: '4px 8px',
                    borderRadius: 4,
                    border: `1px solid ${theme.colors.border.weak}`,
                  }}
                >
                  Score = 100 − temp({assessment.breakdown.tempPenalty}) − power({assessment.breakdown.powerPenalty}) −
                  hwThrottle({assessment.breakdown.throttlePenalty})
                </div>
              )}
            </div>
          </div>

          <div className={cardGridClass} data-testid="sensor-cards">
            {snapshot.sensors.map((sensor) => {
              const selected = sensor.id === selectedSensorId;
              return (
                <button
                  key={sensor.id}
                  type="button"
                  onClick={() => setSelectedSensorId((prev) => (prev === sensor.id ? null : sensor.id))}
                  data-testid={`sensor-card-${sensor.id}`}
                  aria-pressed={selected}
                  style={{
                    textAlign: 'left',
                    padding: compact ? '6px 8px' : '8px 10px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    background: theme.colors.background.secondary,
                    color: theme.colors.text.primary,
                    border: `1px solid ${selected ? '#38BDF8' : theme.colors.border.weak}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                  }}
                >
                  <span style={{ fontSize: 11, color: theme.colors.text.secondary }}>{sensor.label}</span>
                  <strong style={{ fontSize: compact ? 14 : 16 }}>
                    {formatSensorValue(sensor.current, sensor.unit)}
                  </strong>
                </button>
              );
            })}
          </div>

          {selectedSensor && (
            <div
              data-testid="sensor-detail"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '8px 10px',
                borderRadius: 6,
                background: theme.colors.background.secondary,
                border: '1px solid #38BDF8',
                fontSize: 12,
              }}
            >
              <div>
                <strong>{selectedSensor.label}</strong> ({selectedSensor.count} samples): min{' '}
                {formatSensorValue(selectedSensor.min, selectedSensor.unit)} · mean{' '}
                {formatSensorValue(selectedSensor.mean, selectedSensor.unit)} · max{' '}
                {formatSensorValue(selectedSensor.max, selectedSensor.unit)}
              </div>
              <Sparkline values={selectedSensor.recent} color="#38BDF8" />
            </div>
          )}
        </>
      )}

      <div style={{ marginTop: 'auto', paddingTop: 2, fontSize: 11, color: theme.colors.text.secondary }}>
        {STUDENT_NAME_LINE}
      </div>
    </div>
  );
};
