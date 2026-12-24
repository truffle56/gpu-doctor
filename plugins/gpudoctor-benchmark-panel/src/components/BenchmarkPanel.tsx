import React, { useMemo, useState } from 'react';
import { css } from '@emotion/css';
import { PanelProps } from '@grafana/data';
import { useTheme2 } from '@grafana/ui';
import { framesToSamples } from '../frames';
import {
  BenchmarkReport,
  benchmarkToCsv,
  DETECTOR_LABELS,
  FAULT_LABELS,
  LEAKAGE_REPORT,
  NAME_LINE,
  PRECOMPUTED_BENCHMARK,
  PRETRAINED_BUNDLE,
  runBenchmark,
} from '../shared';
import { BenchmarkPanelOptions } from '../types';

function fmtPct(mean: number, std: number): string {
  return `${(mean * 100).toFixed(1)}% ± ${(std * 100).toFixed(1)}%`;
}

function fmtTtd(ttd: { mean: number; std: number } | null, detected: number, total: number): string {
  if (!ttd) {
    return `missed (0/${total})`;
  }
  return `${ttd.mean.toFixed(1)}s ± ${ttd.std.toFixed(1)}s (${detected}/${total})`;
}

export function triggerCsvDownload(csv: string, filename: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const BenchmarkPanel: React.FC<PanelProps<BenchmarkPanelOptions>> = ({ data, options, width, height }) => {
  const theme = useTheme2();
  const [liveReport, setLiveReport] = useState<BenchmarkReport | null>(null);
  const [faultFilter, setFaultFilter] = useState<string>('all');
  const [runError, setRunError] = useState<string | null>(null);

  const samples = useMemo(() => framesToSamples(data.series), [data.series]);
  const activeReport = liveReport ?? PRECOMPUTED_BENCHMARK;

  const displayedRows = useMemo(() => {
    const mode = options.viewMode ?? 'all';
    return activeReport.rows.filter((r) => {
      if (mode === 'overall') {
        return r.fault === 'overall';
      }
      if (faultFilter !== 'all') {
        return r.fault === faultFilter;
      }
      return true;
    });
  }, [activeReport, options.viewMode, faultFilter]);

  const handleRun = (): void => {
    setRunError(null);
    if (samples.length < 120) {
      setRunError(
        `Need at least 120 samples in the query to run a live benchmark (currently ${samples.length}). Switch the query to History mode.`
      );
      return;
    }
    const report = runBenchmark(samples, PRETRAINED_BUNDLE, {
      seed: options.seed ?? 2026,
      onsetCount: Math.max(1, Math.min(20, Math.floor(options.onsetCount ?? 10))),
      intensity: Math.max(0.1, Math.min(1, options.faultIntensity ?? 1)),
      durationSamples: Math.min(180, Math.floor(samples.length * 0.25)),
      warmupSamples: Math.min(60, Math.floor(samples.length * 0.1)),
    });
    setLiveReport(report);
  };

  const handleExport = (): void => {
    triggerCsvDownload(benchmarkToCsv(activeReport), 'gpudoctor-benchmark.csv');
  };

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

  const btnClass = css`
    padding: 4px 10px;
    font-size: 11px;
    font-weight: 600;
    border-radius: 4px;
    cursor: pointer;
    border: 1px solid ${theme.colors.border.medium};
    background: ${theme.colors.background.secondary};
    color: ${theme.colors.text.primary};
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
      position: sticky;
      top: 0;
      background: ${theme.colors.background.primary};
    }
  `;

  const overallRows = activeReport.rows.filter((r) => r.fault === 'overall');

  return (
    <div className={containerClass} data-testid="gpudoctor-benchmark-panel">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 13 }}>Detector Benchmark</strong>
          <span style={{ fontSize: 11, color: theme.colors.text.secondary }} data-testid="benchmark-source-label">
            {liveReport
              ? `Live run (${liveReport.testRows} samples, seed=${liveReport.config.seed})`
              : `Pre-computed normal_test.csv (${PRECOMPUTED_BENCHMARK.testRows} rows, seed=${PRECOMPUTED_BENCHMARK.config.seed})`}
          </span>
          <span
            style={{
              fontSize: 10,
              padding: '1px 6px',
              borderRadius: 8,
              background: LEAKAGE_REPORT.allChecksPassed ? 'rgba(34,197,94,0.16)' : 'rgba(239,68,68,0.16)',
              color: LEAKAGE_REPORT.allChecksPassed ? '#22C55E' : '#EF4444',
            }}
          >
            {LEAKAGE_REPORT.allChecksPassed ? 'Leakage check passed' : 'Leakage warning'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {(options.viewMode ?? 'all') === 'all' && (
            <select
              aria-label="Filter by fault"
              value={faultFilter}
              onChange={(e) => setFaultFilter(e.currentTarget.value)}
              data-testid="benchmark-fault-filter"
              style={{
                fontSize: 11,
                padding: '3px 6px',
                borderRadius: 4,
                background: theme.colors.background.secondary,
                color: theme.colors.text.primary,
                border: `1px solid ${theme.colors.border.medium}`,
              }}
            >
              <option value="all">All faults + overall</option>
              <option value="overall">Overall only</option>
              <option value="power_spike">Power spike</option>
              <option value="thermal_creep">Thermal creep</option>
              <option value="fan_stall">Fan stall</option>
              <option value="power_temp_high_util_low">Power/temp high, util low</option>
            </select>
          )}
          <button type="button" className={btnClass} onClick={handleRun} data-testid="benchmark-run-btn">
            Run benchmark
          </button>
          <button type="button" className={btnClass} onClick={handleExport} data-testid="benchmark-export-btn">
            Export CSV
          </button>
        </div>
      </div>

      {errorMessage && (
        <div style={{ fontSize: 11, color: '#EF4444' }} role="alert" data-testid="benchmark-panel-error">
          Query error (showing saved results): {errorMessage}
        </div>
      )}

      {runError && (
        <div style={{ fontSize: 11, color: '#F59E0B' }} role="alert" data-testid="benchmark-run-error">
          {runError}
        </div>
      )}

      {/* Compact overall F1 bar summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 6 }}>
        {overallRows.map((row) => (
          <div
            key={row.detector}
            style={{
              padding: '6px 8px',
              borderRadius: 5,
              background: theme.colors.background.secondary,
              border: `1px solid ${theme.colors.border.weak}`,
              fontSize: 11,
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: 2 }}>{DETECTOR_LABELS[row.detector]}</div>
            <div>
              F1: <strong>{(row.summary.f1.mean * 100).toFixed(1)}%</strong> · FPR:{' '}
              {(row.summary.fpr.mean * 100).toFixed(1)}%
            </div>
            <div style={{ height: 5, background: theme.colors.border.weak, borderRadius: 3, marginTop: 4, overflow: 'hidden' }}>
              <div style={{ width: `${Math.min(100, row.summary.f1.mean * 100).toFixed(1)}%`, height: '100%', background: '#38BDF8' }} />
            </div>
          </div>
        ))}
      </div>

      {displayedRows.length === 0 ? (
        <div style={{ padding: 16, textAlign: 'center', color: theme.colors.text.secondary }} data-testid="benchmark-empty">
          No benchmark rows match the current filter.
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 160, overflow: 'auto' }}>
          <table className={tableClass} data-testid="benchmark-table">
            <thead>
              <tr>
                <th>Fault</th>
                <th>Detector</th>
                <th>Precision</th>
                <th>Recall</th>
                <th>F1</th>
                <th>FPR</th>
                <th>Time to Detection</th>
              </tr>
            </thead>
            <tbody>
              {displayedRows.map((r) => (
                <tr key={`${r.fault}-${r.detector}`}>
                  <td>{r.fault === 'overall' ? <strong>Overall</strong> : FAULT_LABELS[r.fault]}</td>
                  <td>{DETECTOR_LABELS[r.detector]}</td>
                  <td>{fmtPct(r.summary.precision.mean, r.summary.precision.std)}</td>
                  <td>{fmtPct(r.summary.recall.mean, r.summary.recall.std)}</td>
                  <td>
                    <strong>{fmtPct(r.summary.f1.mean, r.summary.f1.std)}</strong>
                  </td>
                  <td>{fmtPct(r.summary.fpr.mean, r.summary.fpr.std)}</td>
                  <td>{fmtTtd(r.summary.ttdSec, r.summary.detectedRuns, r.summary.totalRuns)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div
        style={{
          marginTop: 'auto',
          paddingTop: 2,
          fontSize: 11,
          color: theme.colors.text.secondary,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 6,
        }}
      >
        <span>{NAME_LINE}</span>
        <span>Synthetic faults on a single NVIDIA RTX 2070; thresholds = p99 on held-out train blocks.</span>
      </div>
    </div>
  );
};
