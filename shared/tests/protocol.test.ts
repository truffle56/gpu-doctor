import { parseClientMessage, parseServerMessage } from '../src/protocol';

describe('protocol parsing', () => {
  it('accepts valid client messages and clamps intensity', () => {
    expect(parseClientMessage('{"type":"ping","id":"a"}')).toEqual({ type: 'ping', id: 'a' });
    expect(parseClientMessage('{"type":"setFault","fault":"fan_stall","intensity":3}')).toEqual({
      type: 'setFault',
      fault: 'fan_stall',
      intensity: 1,
    });
  });
  it('rejects malformed client messages', () => {
    expect(parseClientMessage('not json')).toBeNull();
    expect(parseClientMessage('{"type":"setFault","fault":"meltdown","intensity":1}')).toBeNull();
    expect(parseClientMessage('{"type":"history","fault":"none","intensity":1}')).toBeNull();
  });
  it('validates server samples', () => {
    const sample = { timestamp: 1, temp_c: 50, util_pct: null, power_w: 1, fan_pct: 0, clock_mhz: 300, throttle_reasons: 1 };
    expect(parseServerMessage(JSON.stringify({ type: 'sample', sample, injected: false }))).toEqual({
      type: 'sample',
      sample,
      injected: false,
    });
    expect(parseServerMessage(JSON.stringify({ type: 'sample', sample: { ...sample, temp_c: 'hot' }, injected: false }))).toBeNull();
  });
});
