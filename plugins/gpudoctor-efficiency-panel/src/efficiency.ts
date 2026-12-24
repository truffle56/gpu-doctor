import type { DataFrame } from '@grafana/data';
import { EfficiencyPoint, EfficiencyStats, LinearFit } from './types';

function readNum(values: { length: number; [index: number]: unknown } | undefined, i: number): number | null {
  if (!values || i >= values.length) return null;
  const v = values[i];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function fitLinearRegression(points: readonly EfficiencyPoint[]): LinearFit | null {
  const n = points.length;
  if (n < 2) return null;
  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.util;
    my += p.power;
  }
  mx /= n;
  my /= n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of points) {
    const dx = p.util - mx;
    const dy = p.power - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx < 1e-9) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const r2 = syy > 1e-9 ? Math.min(1, Math.max(0, (sxy * sxy) / (sxx * syy))) : 0;
  return { slope, intercept, r2 };
}

export function extractEfficiencyStats(frames: readonly DataFrame[]): EfficiencyStats {
  for (const frame of frames) {
    const byName = new Map(frame.fields.map((f) => [f.name, f.values]));
    const utilVals = byName.get('util_pct');
    const powerVals = byName.get('power_w');
    if (!utilVals || !powerVals || utilVals.length === 0) continue;

    const tempVals = byName.get('temp_c');
    const injVals = byName.get('fault_injected');
    const n = Math.min(utilVals.length, powerVals.length);
    const points: EfficiencyPoint[] = [];

    for (let i = 0; i < n; i++) {
      const util = readNum(utilVals, i);
      const power = readNum(powerVals, i);
      if (util === null || power === null) continue;
      const inj = readNum(injVals, i);
      points.push({
        util,
        power,
        temp: readNum(tempVals, i),
        injected: inj !== null && inj > 0,
      });
    }

    if (points.length > 0) {
      const idle = points.filter((p) => p.util < 10);
      const active = points.filter((p) => p.util >= 10);
      const avgIdlePowerW = idle.length > 0 ? idle.reduce((a, p) => a + p.power, 0) / idle.length : null;
      const avgWattsPerPct =
        active.length > 0 ? active.reduce((a, p) => a + p.power / p.util, 0) / active.length : null;
      return {
        points,
        fit: fitLinearRegression(points),
        avgIdlePowerW,
        avgWattsPerPct,
      };
    }
  }
  return { points: [], fit: null, avgIdlePowerW: null, avgWattsPerPct: null };
}

export function tempColor(tempC: number | null): string {
  if (tempC === null) return '#38BDF8';
  if (tempC >= 80) return '#EF4444';
  if (tempC >= 70) return '#F59E0B';
  if (tempC >= 60) return '#22C55E';
  return '#38BDF8';
}
