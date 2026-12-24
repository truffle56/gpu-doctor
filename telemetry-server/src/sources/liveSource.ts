import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import * as readline from 'node:readline';
import { parseTelemetryLine } from '../shared';
import { SampleListener, SampleSource } from './types';

/** Same fields, in the same order, as the recorded CSV files. */
export const NVIDIA_SMI_QUERY =
  'timestamp,temperature.gpu,utilization.gpu,power.draw,fan.speed,clocks.current.sm,clocks_event_reasons.active';

/** Streams readings from `nvidia-smi -lms`. Runs on the host only. */
export class LiveSource implements SampleSource {
  readonly mode = 'live' as const;
  readonly name = 'nvidia-smi';
  private child: ChildProcessWithoutNullStreams | null = null;
  private bad = 0;
  private stopping = false;

  constructor(private readonly intervalMs: number) {}

  start(listener: SampleListener): void {
    this.stopping = false;
    const args = [`--query-gpu=${NVIDIA_SMI_QUERY}`, '--format=csv,noheader,nounits', '-lms', String(this.intervalMs)];
    const child = spawn('nvidia-smi', args, { windowsHide: true });
    this.child = child;

    child.on('error', (err) => {
      console.error(`[live] cannot run nvidia-smi: ${err.message}. Is the NVIDIA driver installed and on PATH?`);
      process.exit(1);
    });
    child.on('exit', (code) => {
      if (!this.stopping) {
        console.error(`[live] nvidia-smi exited unexpectedly (code ${code ?? 'null'})`);
        process.exit(1);
      }
    });
    child.stderr.on('data', (chunk: Buffer) => console.error(`[live] nvidia-smi: ${chunk.toString().trim()}`));

    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      if (line.trim() === '') {
        return;
      }
      const parsed = parseTelemetryLine(line);
      if (parsed.ok) {
        listener(parsed.sample);
      } else {
        this.bad += 1;
        console.warn(`[live] skipped bad row (${parsed.reason}): ${line}`);
      }
    });
  }

  stop(): void {
    this.stopping = true;
    this.child?.kill();
    this.child = null;
  }

  badRows(): number {
    return this.bad;
  }
}
