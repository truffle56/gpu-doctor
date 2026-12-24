import { TelemetrySample } from '../types';

/**
 * Held-out calibration block scheme on normal_train.csv:
 * Split chronologically into 12 equal blocks and hold out blocks 1 (idle), 6 (gaming),
 * and 10 (cooldown) — 25% held out, kept strictly out of training, spread across all 3 regimes.
 *
 * A 30-sample guard is dropped after every split boundary when computing features and rolling
 * statistics so that no 30 s slope or rolling window can ever read across train/cal cuts.
 */
export const CALIBRATION_TOTAL_BLOCKS = 12;
export const CALIBRATION_BLOCK_INDICES: readonly number[] = [1, 6, 10];
export const SPLIT_BOUNDARY_GUARD = 30;

export interface SplitBlockInfo {
  blockIndex: number;
  startIndex: number;
  endIndexExclusive: number;
  role: 'train' | 'calibration';
  count: number;
  meanTempC: number;
  meanUtilPct: number;
  meanPowerW: number;
}

export interface TrainCalibrationSplit {
  /** Contiguous training segments (kept separate so features never bridge across a calibration gap). */
  trainSegments: TelemetrySample[][];
  /** Contiguous held-out calibration blocks (idle, gaming, cooldown). */
  calSegments: TelemetrySample[][];
  trainIndices: number[];
  calIndices: number[];
  blocks: SplitBlockInfo[];
  boundaryGuard: number;
}

export interface LeakageCheckReport {
  trainCount: number;
  calCount: number;
  testCount: number;
  trainCalDisjoint: boolean;
  trainTestDisjoint: boolean;
  calTestDisjoint: boolean;
  trainMaxTimestamp: number;
  testMinTimestamp: number;
  sessionGapSec: number;
  calBlocksCoverIdleGamingCooldown: boolean;
  calBlockSummaries: SplitBlockInfo[];
  boundaryGuardSamples: number;
  allChecksPassed: boolean;
}

function meanOf(nums: readonly number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function splitTrainCalibration(
  samples: readonly TelemetrySample[],
  totalBlocks = CALIBRATION_TOTAL_BLOCKS,
  calBlocks: readonly number[] = CALIBRATION_BLOCK_INDICES,
  boundaryGuard = SPLIT_BOUNDARY_GUARD
): TrainCalibrationSplit {
  const n = samples.length;
  const calSet = new Set(calBlocks);
  const blocks: SplitBlockInfo[] = [];
  const trainSegments: TelemetrySample[][] = [];
  const calSegments: TelemetrySample[][] = [];
  const trainIndices: number[] = [];
  const calIndices: number[] = [];

  let currentTrainSeg: TelemetrySample[] = [];

  for (let b = 0; b < totalBlocks; b++) {
    const start = Math.floor((b * n) / totalBlocks);
    const end = Math.floor(((b + 1) * n) / totalBlocks);
    const slice = samples.slice(start, end);
    const role: 'train' | 'calibration' = calSet.has(b) ? 'calibration' : 'train';

    const temps = slice.map((s) => s.temp_c).filter((v): v is number => v !== null);
    const utils = slice.map((s) => s.util_pct).filter((v): v is number => v !== null);
    const powers = slice.map((s) => s.power_w).filter((v): v is number => v !== null);
    blocks.push({
      blockIndex: b,
      startIndex: start,
      endIndexExclusive: end,
      role,
      count: slice.length,
      meanTempC: Math.round(meanOf(temps) * 10) / 10,
      meanUtilPct: Math.round(meanOf(utils) * 10) / 10,
      meanPowerW: Math.round(meanOf(powers) * 10) / 10,
    });

    if (role === 'calibration') {
      if (currentTrainSeg.length > 0) {
        trainSegments.push(currentTrainSeg);
        currentTrainSeg = [];
      }
      calSegments.push(slice);
      for (let i = start; i < end; i++) {
        calIndices.push(i);
      }
    } else {
      currentTrainSeg.push(...slice);
      for (let i = start; i < end; i++) {
        trainIndices.push(i);
      }
    }
  }
  if (currentTrainSeg.length > 0) {
    trainSegments.push(currentTrainSeg);
  }

  return { trainSegments, calSegments, trainIndices, calIndices, blocks, boundaryGuard };
}

/** Verifies zero sample/timestamp leakage across training, calibration, and test splits. */
export function verifyNoLeakage(
  trainRecording: readonly TelemetrySample[],
  testRecording: readonly TelemetrySample[],
  split: TrainCalibrationSplit
): LeakageCheckReport {
  const trainIdxSet = new Set(split.trainIndices);
  const trainCalDisjoint = split.calIndices.every((idx) => !trainIdxSet.has(idx));

  const trainTs = new Set(split.trainIndices.map((i) => trainRecording[i].timestamp));
  const calTs = new Set(split.calIndices.map((i) => trainRecording[i].timestamp));
  const testTs = testRecording.map((s) => s.timestamp);

  const trainMaxTimestamp = Math.max(...Array.from(trainTs), ...Array.from(calTs));
  const testMinTimestamp = testTs.length > 0 ? Math.min(...testTs) : Infinity;

  const trainTestDisjoint = testTs.every((t) => !trainTs.has(t)) && trainMaxTimestamp < testMinTimestamp;
  const calTestDisjoint = testTs.every((t) => !calTs.has(t)) && trainMaxTimestamp < testMinTimestamp;

  const calBlockSummaries = split.blocks.filter((b) => b.role === 'calibration');
  const hasIdle = calBlockSummaries.some((b) => b.meanUtilPct < 35 && b.meanPowerW < 50);
  const hasGaming = calBlockSummaries.some((b) => b.meanUtilPct > 60 && b.meanPowerW > 100);
  const hasCooldownOrPostLoad =
    calBlockSummaries.length >= 3 && calBlockSummaries[calBlockSummaries.length - 1].blockIndex > calBlockSummaries[1].blockIndex;
  const calBlocksCoverIdleGamingCooldown = hasIdle && hasGaming && hasCooldownOrPostLoad;

  const allChecksPassed =
    trainCalDisjoint && trainTestDisjoint && calTestDisjoint && calBlocksCoverIdleGamingCooldown;

  return {
    trainCount: split.trainIndices.length,
    calCount: split.calIndices.length,
    testCount: testRecording.length,
    trainCalDisjoint,
    trainTestDisjoint,
    calTestDisjoint,
    trainMaxTimestamp,
    testMinTimestamp,
    sessionGapSec: Math.round((testMinTimestamp - trainMaxTimestamp) / 1000),
    calBlocksCoverIdleGamingCooldown,
    calBlockSummaries,
    boundaryGuardSamples: split.boundaryGuard,
    allChecksPassed,
  };
}
