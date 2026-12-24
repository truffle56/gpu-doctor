import { Recording } from '../recording';
import { SampleListener, SampleSource } from './types';

/** Loops over a recording, emitting one sample per interval with the timestamp rewritten to now. */
export class ReplaySource implements SampleSource {
  readonly mode = 'replay' as const;
  readonly name: string;
  private timer: NodeJS.Timeout | null = null;
  private index = 0;

  constructor(
    private readonly recording: Recording,
    private readonly intervalMs: number
  ) {
    this.name = recording.name;
  }

  start(listener: SampleListener): void {
    this.stop();
    this.timer = setInterval(() => {
      const sample = this.recording.samples[this.index];
      this.index = (this.index + 1) % this.recording.samples.length;
      if (this.index === 0) {
        console.log(`[replay] reached end of ${this.name}, looping`);
      }
      listener({ ...sample, timestamp: Date.now() });
    }, this.intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  badRows(): number {
    return 0;
  }
}
