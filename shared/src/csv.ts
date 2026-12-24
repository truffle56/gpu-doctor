import { TelemetrySample } from './types';

/**
 * CSV contract (by position): timestamp, temp_c, util_pct, power_w, fan_pct,
 * clock_mhz, throttle_reasons. Values are trimmed, "[N/A]" style values become
 * null, unit suffixes from nvidia-smi ("12.3 W", "45 %", "300 MHz") are accepted.
 */
export const EXPECTED_COLUMNS = 7;

export type LineResult = { ok: true; sample: TelemetrySample } | { ok: false; reason: string };

export interface BadRow {
  line: number;
  reason: string;
}

export interface ParseResult {
  samples: TelemetrySample[];
  badRows: number;
  badRowDetails: BadRow[];
  headerSkipped: boolean;
}

type NumberResult = { ok: true; value: number | null } | { ok: false };

const MISSING = /^\[?\s*(n\/a|not supported|unknown error|unknown)\s*\]?$/i;
const NUMBER_WITH_UNIT = /^(-?\d+(?:\.\d+)?)\s*(%|w|mhz|c)?$/i;
const NAIVE_DATETIME = /^(\d{4})[/-](\d{2})[/-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?$/;

function isMissing(value: string): boolean {
  return value === '' || MISSING.test(value);
}

/** Parses "2026/12/24 16:33:47.022" (local time), ISO strings or epoch s/ms. */
export function parseTimestamp(raw: string): number | null {
  const s = raw.trim();
  if (s === '') {
    return null;
  }
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n < 1e11 ? Math.round(n * 1000) : Math.round(n);
  }
  const m = NAIVE_DATETIME.exec(s);
  if (m) {
    const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number);
    const ms = m[7] ? Math.round(Number(`0.${m[7]}`) * 1000) : 0;
    const d = new Date(year, month - 1, day, hour, minute, second, ms);
    const valid =
      d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day && hour < 24 && minute < 60 && second < 60;
    return valid ? d.getTime() : null;
  }
  const iso = Date.parse(s);
  return Number.isNaN(iso) ? null : iso;
}

export function parseMetric(raw: string): NumberResult {
  const s = raw.trim();
  if (isMissing(s)) {
    return { ok: true, value: null };
  }
  const m = NUMBER_WITH_UNIT.exec(s);
  if (!m) {
    return { ok: false };
  }
  const value = Number(m[1]);
  return Number.isFinite(value) ? { ok: true, value } : { ok: false };
}

export function parseThrottle(raw: string): NumberResult {
  const s = raw.trim();
  if (isMissing(s)) {
    return { ok: true, value: null };
  }
  if (/^0x[0-9a-f]+$/i.test(s)) {
    return { ok: true, value: parseInt(s.slice(2), 16) };
  }
  if (/^\d+$/.test(s)) {
    return { ok: true, value: Number(s) };
  }
  return { ok: false };
}

const METRIC_COLUMNS = ['temp_c', 'util_pct', 'power_w', 'fan_pct', 'clock_mhz'] as const;

export function parseTelemetryLine(line: string): LineResult {
  const cols = line.split(',');
  if (cols.length !== EXPECTED_COLUMNS) {
    return { ok: false, reason: `expected ${EXPECTED_COLUMNS} columns, got ${cols.length}` };
  }
  const timestamp = parseTimestamp(cols[0]);
  if (timestamp === null) {
    return { ok: false, reason: `invalid timestamp "${cols[0].trim()}"` };
  }
  const values: Partial<Record<(typeof METRIC_COLUMNS)[number], number | null>> = {};
  for (let i = 0; i < METRIC_COLUMNS.length; i++) {
    const parsed = parseMetric(cols[i + 1]);
    if (!parsed.ok) {
      return { ok: false, reason: `invalid ${METRIC_COLUMNS[i]} "${cols[i + 1].trim()}"` };
    }
    values[METRIC_COLUMNS[i]] = parsed.value;
  }
  const throttle = parseThrottle(cols[6]);
  if (!throttle.ok) {
    return { ok: false, reason: `invalid throttle_reasons "${cols[6].trim()}"` };
  }
  return {
    ok: true,
    sample: {
      timestamp,
      temp_c: values.temp_c ?? null,
      util_pct: values.util_pct ?? null,
      power_w: values.power_w ?? null,
      fan_pct: values.fan_pct ?? null,
      clock_mhz: values.clock_mhz ?? null,
      throttle_reasons: throttle.value,
    },
  };
}

/** Parses a whole recording. Blank lines and "#" comments are ignored; the header is skipped. */
export function parseTelemetryCsv(text: string): ParseResult {
  const result: ParseResult = { samples: [], badRows: 0, badRowDetails: [], headerSkipped: false };
  let seenContent = false;
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      return;
    }
    const parsed = parseTelemetryLine(trimmed);
    const firstContent = !seenContent;
    seenContent = true;
    if (parsed.ok) {
      result.samples.push(parsed.sample);
      return;
    }
    if (firstContent && /[a-z]/i.test(trimmed.split(',')[1] ?? '') && parseTimestamp(trimmed.split(',')[0]) === null) {
      result.headerSkipped = true;
      return;
    }
    result.badRows += 1;
    result.badRowDetails.push({ line: index + 1, reason: parsed.reason });
  });
  return result;
}
