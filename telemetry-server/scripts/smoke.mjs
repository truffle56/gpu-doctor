// End-to-end smoke test against a running server: node scripts/smoke.mjs [ws://localhost:8787]
import WebSocket from 'ws';

const url = process.argv[2] ?? 'ws://localhost:8787';
const fail = (msg) => {
  console.error(`SMOKE FAIL: ${msg}`);
  process.exit(1);
};

function session(onOpen, onMessage, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('timeout'));
    }, timeoutMs);
    const done = (value) => {
      clearTimeout(timer);
      ws.close();
      resolve(value);
    };
    ws.on('open', () => onOpen(ws));
    ws.on('message', (data) => onMessage(JSON.parse(data.toString()), done, ws));
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

const pong = await session(
  (ws) => ws.send(JSON.stringify({ type: 'ping', id: 'smoke' })),
  (m, done) => m.type === 'pong' && done(m)
).catch((e) => fail(`ping: ${e.message}`));
console.log('pong info:', JSON.stringify(pong.info));

const samples = await session(
  (ws) => ws.send(JSON.stringify({ type: 'subscribe', fault: 'power_spike', intensity: 1 })),
  (() => {
    const got = [];
    return (m, done) => {
      if (m.type === 'sample') {
        got.push(m);
        if (got.length === 3) done(got);
      }
    };
  })()
).catch((e) => fail(`stream: ${e.message}`));
for (const s of samples) {
  const age = Date.now() - s.sample.timestamp;
  console.log(`sample injected=${s.injected} power_w=${s.sample.power_w} temp_c=${s.sample.temp_c} age_ms=${age}`);
  if (!s.injected) fail('fault was not applied to stream');
  if (age > 5000) fail('stream timestamp is not current');
}

const history = await session(
  (ws) => ws.send(JSON.stringify({ type: 'history', requestId: 'h1', fault: 'thermal_creep', intensity: 1 })),
  (m, done) => (m.type === 'history' || m.type === 'error') && done(m)
).catch((e) => fail(`history: ${e.message}`));
if (history.type !== 'history') fail(`history error: ${history.message}`);
const n = history.samples.length;
const firstInjected = history.injected.indexOf(true);
const lastAge = Date.now() - history.samples[n - 1].timestamp;
console.log(`history rows=${n} firstInjected=${firstInjected} injectedCount=${history.injected.filter(Boolean).length} lastAge_ms=${lastAge}`);
if (firstInjected !== Math.floor(n / 2)) fail('history fault onset not at the middle');
if (lastAge > 5000) fail('history timestamps not rewritten to now');

const invalid = await session(
  (ws) => ws.send('garbage'),
  (m, done) => done(m)
).catch((e) => fail(`invalid: ${e.message}`));
if (invalid.type !== 'error') fail('invalid message not rejected');
console.log('invalid message ->', JSON.stringify(invalid));
console.log('SMOKE OK');
