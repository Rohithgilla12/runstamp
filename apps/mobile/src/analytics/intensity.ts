import type { Activity } from '../data/models';
import { classifyAvgHr } from './hrZones';
import { trailingWeeks, weekIndexer, type WeekKey } from './week';

type IntensityRun = Pick<Activity, 'date' | 'seconds' | 'avgHr'>;

export const INTENSITY_METHOD_NOTE =
  "Estimated from each run's average heart rate. A whole run counts toward one zone.";

type Band = 'easy' | 'moderate' | 'hard';

const BAND_BY_ZONE: Record<1 | 2 | 3 | 4 | 5, Band> = {
  1: 'easy',
  2: 'easy',
  3: 'moderate',
  4: 'hard',
  5: 'hard',
};

export interface WeekIntensity {
  weekKey: WeekKey;
  easy: number;
  moderate: number;
  hard: number;
  /** Seconds of runs with HR, the denominator of the three fractions. */
  seconds: number;
}

/** Seconds-weighted easy/moderate/hard fractions per ISO week, oldest first. */
export function weeklyIntensity(
  activities: readonly IntensityRun[],
  endDate: Date,
  weeks: number,
  hrMax: number,
  hrResting: number,
): WeekIntensity[] {
  const keys = trailingWeeks(endDate, weeks);
  const totals = keys.map(() => ({ easy: 0, moderate: 0, hard: 0 }));
  const indexOf = weekIndexer(keys);
  for (const a of activities) {
    const zone = classifyAvgHr(a.avgHr, hrMax, hrResting);
    const i = indexOf(a.date);
    if (zone === null || i < 0) continue;
    totals[i][BAND_BY_ZONE[zone]] += a.seconds;
  }
  return keys.map((weekKey, i) => {
    const t = totals[i];
    const seconds = t.easy + t.moderate + t.hard;
    if (seconds <= 0) return { weekKey, easy: 0, moderate: 0, hard: 0, seconds: 0 };
    return { weekKey, easy: t.easy / seconds, moderate: t.moderate / seconds, hard: t.hard / seconds, seconds };
  });
}

/** Seconds-weighted easy fraction over the last `lastWeeks` weeks, or null without HR runs. */
export function easyShare(series: readonly WeekIntensity[], lastWeeks = 4): number | null {
  let easy = 0;
  let total = 0;
  for (const w of series.slice(-lastWeeks)) {
    easy += w.easy * w.seconds;
    total += w.seconds;
  }
  return total > 0 ? easy / total : null;
}
