import { FaultType, injectFault, TelemetrySample } from './shared';
import { Recording, rewriteToNow } from './recording';

export interface HistoryResult {
  samples: TelemetrySample[];
  injected: boolean[];
}

/**
 * Whole recording with timestamps ending now. A requested fault starts halfway
 * through the recording and lasts until the end.
 */
export function buildHistory(recording: Recording, fault: FaultType, intensity: number, now: number): HistoryResult {
  const samples = rewriteToNow(recording.samples, now);
  const { samples: out, labels } = injectFault(samples, {
    type: fault,
    intensity,
    onsetIndex: Math.floor(samples.length / 2),
  });
  return { samples: out, injected: labels };
}
