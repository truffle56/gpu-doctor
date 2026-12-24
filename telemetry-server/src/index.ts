import * as path from 'node:path';
import { parseArgs, USAGE } from './args';
import { loadRecording, Recording, TEMP_RECORDING, TEST_RECORDING } from './recording';
import { createTelemetryServer } from './server';
import { LiveSource } from './sources/liveSource';
import { ReplaySource } from './sources/replaySource';
import { SampleSource } from './sources/types';

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2), { dataDir: path.resolve(__dirname, '..', '..', 'data'), env: process.env });
  if (args.help) {
    console.log(USAGE);
    return;
  }

  let recording: Recording | null = null;
  try {
    recording = loadRecording(args.file, args.dataDir);
    console.log(`[recording] ${recording.path}: ${recording.samples.length} rows, ${recording.badRows} bad rows skipped`);
    if (recording.temporary) {
      console.warn(`[recording] WARNING: ${TEST_RECORDING} is missing; using temporary placeholder ${TEMP_RECORDING}. Not for evaluation.`);
    }
  } catch (err) {
    if (!args.live) {
      throw err;
    }
    console.warn(`[recording] ${errorMessage(err)}; history mode will be unavailable`);
  }

  let source: SampleSource;
  if (args.live) {
    source = new LiveSource(args.intervalMs);
  } else if (recording) {
    source = new ReplaySource(recording, args.intervalMs);
  } else {
    throw new Error('No recording available for replay');
  }

  const server = createTelemetryServer({ source, recording, host: args.host, port: args.port, intervalMs: args.intervalMs });
  await server.listen();
  console.log(`[server] ${source.mode} mode (${source.name}) on ws://${args.host}:${args.port} every ${args.intervalMs} ms`);

  const shutdown = (): void => {
    console.log('[server] shutting down');
    server.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  console.error(`[server] ${errorMessage(err)}`);
  process.exit(1);
});
