import { parseMetric, parseTelemetryCsv, parseTelemetryLine, parseThrottle, parseTimestamp } from '../src/csv';

const HEADER =
  'timestamp, temperature.gpu, utilization.gpu [%], power.draw [W], fan.speed [%], clocks.current.sm [MHz], clocks_event_reasons.active';

describe('parseTimestamp', () => {
  it('parses nvidia-smi local timestamps with milliseconds', () => {
    expect(parseTimestamp(' 2026/12/24 16:33:47.022 ')).toBe(new Date(2026, 11, 24, 16, 33, 47, 22).getTime());
  });
  it('parses epoch seconds and milliseconds', () => {
    expect(parseTimestamp('1700000000')).toBe(1700000000000);
    expect(parseTimestamp('1700000000123')).toBe(1700000000123);
  });
  it('rejects garbage and impossible dates', () => {
    expect(parseTimestamp('yesterday')).toBeNull();
    expect(parseTimestamp('2026/02/30 10:00:00')).toBeNull();
    expect(parseTimestamp('')).toBeNull();
  });
});

describe('parseMetric / parseThrottle', () => {
  it('trims, accepts unit suffixes and maps [N/A] to null', () => {
    expect(parseMetric(' 11.96 ')).toEqual({ ok: true, value: 11.96 });
    expect(parseMetric('152.69 W')).toEqual({ ok: true, value: 152.69 });
    expect(parseMetric('45 %')).toEqual({ ok: true, value: 45 });
    expect(parseMetric(' [N/A] ')).toEqual({ ok: true, value: null });
    expect(parseMetric('[Not Supported]')).toEqual({ ok: true, value: null });
    expect(parseMetric('abc')).toEqual({ ok: false });
  });
  it('parses hex throttle bitmasks', () => {
    expect(parseThrottle('0x0000000000000004')).toEqual({ ok: true, value: 4 });
    expect(parseThrottle('[N/A]')).toEqual({ ok: true, value: null });
    expect(parseThrottle('0xZZ')).toEqual({ ok: false });
  });
});

describe('parseTelemetryLine', () => {
  it('maps columns by position', () => {
    const r = parseTelemetryLine('2026/12/24 16:33:47.022, 55, 1, 11.96, 0, 300, 0x0000000000000001');
    expect(r).toEqual({
      ok: true,
      sample: {
        timestamp: new Date(2026, 11, 24, 16, 33, 47, 22).getTime(),
        temp_c: 55,
        util_pct: 1,
        power_w: 11.96,
        fan_pct: 0,
        clock_mhz: 300,
        throttle_reasons: 1,
      },
    });
  });
  it('preserves fan_pct > 100 (up to 111), brief 0 while hot, and 0x4C throttle bitmask', () => {
    const highFan = parseTelemetryLine('2026/12/24 16:41:05.328, 73, 84, 152.69, 111, 1890, 0x000000000000004C');
    expect(highFan.ok).toBe(true);
    if (highFan.ok) {
      expect(highFan.sample.fan_pct).toBe(111);
      expect(highFan.sample.throttle_reasons).toBe(0x4c);
    }
    const zeroFanHot = parseTelemetryLine('2026/12/24 16:41:06.328, 75, 80, 150.00, 0, 1860, 0x0000000000000004');
    expect(zeroFanHot.ok).toBe(true);
    if (zeroFanHot.ok) {
      expect(zeroFanHot.sample.fan_pct).toBe(0);
      expect(zeroFanHot.sample.temp_c).toBe(75);
      expect(zeroFanHot.sample.throttle_reasons).toBe(0x4);
    }
  });
  it('rejects rows with the wrong number of columns', () => {
    const r = parseTelemetryLine('2026/12/24 16:33:47.022, 55, 1');
    expect(r.ok).toBe(false);
  });
});

describe('parseTelemetryCsv', () => {
  it('skips header, blanks and comments, and counts bad rows', () => {
    const text = [
      '# comment line',
      HEADER,
      '2026/12/24 16:33:47.022, 55, 1, 11.96, 0, 300, 0x0000000000000001',
      '',
      '2026/12/24 16:33:48.066, [N/A], 1, 12.33, 0, 300, 0x0000000000000001',
      'not,a,valid,row,at,all,x',
      '2026/12/24 16:33:49.098, 55, 1',
      '2026/12/24 16:33:50.128, 56, 0, 11.86, 0, 300, 0x0000000000000001\r',
    ].join('\n');
    const r = parseTelemetryCsv(text);
    expect(r.headerSkipped).toBe(true);
    expect(r.samples).toHaveLength(3);
    expect(r.samples[1].temp_c).toBeNull();
    expect(r.badRows).toBe(2);
    expect(r.badRowDetails.map((b) => b.line)).toEqual([6, 7]);
  });
  it('counts a non-header first line as a bad row', () => {
    const r = parseTelemetryCsv('2026/12/24 16:33:47.022, 55, 1, oops, 0, 300, 0x1\n');
    expect(r.headerSkipped).toBe(false);
    expect(r.badRows).toBe(1);
  });
});
