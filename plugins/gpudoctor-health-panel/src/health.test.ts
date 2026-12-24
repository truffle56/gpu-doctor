import { computeHealthScore, decodeThrottleReasons, formatHexMask } from './health';

describe('decodeThrottleReasons', () => {
  it('decodes 0x4 (SW Power Cap) and 0x4C (normal gaming combination)', () => {
    const f4 = decodeThrottleReasons(0x4);
    expect(f4.map((f) => f.label)).toEqual(['SW Power Cap']);
    expect(f4[0].severity).toBe('info');

    const f4c = decodeThrottleReasons(0x4c);
    expect(f4c.map((f) => f.hex)).toEqual(['0x4', '0x8', '0x40']);
    expect(formatHexMask(0x4c)).toBe('0x4C');
  });

  it('handles null and zero cleanly', () => {
    expect(decodeThrottleReasons(null)).toEqual([]);
    expect(decodeThrottleReasons(0)).toEqual([]);
    expect(formatHexMask(null)).toBe('—');
  });
});

describe('computeHealthScore', () => {
  const opts = { tempWarningC: 78, tempCriticalC: 90, powerWarningW: 180 };

  it('returns 100 for cool GPU with normal 0x4 SW Power Cap', () => {
    const res = computeHealthScore(65, 150, 0x4, opts);
    expect(res.score).toBe(100);
    expect(res.status).toBe('Healthy');
  });

  it('reduces score smoothly as temperature, power, and HW throttle rise', () => {
    const warm = computeHealthScore(84, 205, 0x4, opts);
    expect(warm.score).toBe(65);
    expect(warm.status).toBe('Watch');

    const hot = computeHealthScore(92, 235, 0x4c, opts);
    expect(hot.score).toBe(0);
    expect(hot.status).toBe('Critical');
  });
});
