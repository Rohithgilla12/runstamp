import type { Activity } from '../data/models';
import { labelWeek, parseLocalDate, trailingWeeks, weekIndexer, weekKeyFor, type WeekKey } from './week';

type VolumeRun = Pick<Activity, 'date' | 'distance' | 'seconds'>;

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'] as const;

export interface WeekVolume {
  weekKey: WeekKey;
  km: number;
  runs: number;
  longRunKm: number;
  seconds: number;
}

export interface Biggest {
  key: string;
  label: string;
  km: number;
}

/** Contiguous weekly totals for the `weeks` ISO weeks ending at `endDate`, oldest first. */
export function weeklyVolume(activities: readonly VolumeRun[], endDate: Date, weeks: number): WeekVolume[] {
  const keys = trailingWeeks(endDate, weeks);
  const out: WeekVolume[] = keys.map((weekKey) => ({ weekKey, km: 0, runs: 0, longRunKm: 0, seconds: 0 }));
  const indexOf = weekIndexer(keys);
  for (const a of activities) {
    const i = indexOf(a.date);
    if (i < 0) continue;
    const w = out[i];
    w.km += a.distance;
    w.runs += 1;
    w.seconds += a.seconds;
    if (a.distance > w.longRunKm) w.longRunKm = a.distance;
  }
  return out;
}

/** Last week's km against the mean of the `window` weeks before it, in percent. */
export function rampPct(series: readonly WeekVolume[], window = 4): number | null {
  if (series.length < window + 1) return null;
  const last = series[series.length - 1].km;
  const baseline = series.slice(-window - 1, -1).reduce((s, w) => s + w.km, 0) / window;
  if (baseline <= 0) return null;
  return ((last - baseline) / baseline) * 100;
}

export interface VolumeWindow {
  weeks: WeekVolume[];
  /** Trailing `window`-week mean km per bar, looking back past the first bar. */
  ramp: number[];
  /** The bar with the most km; ties go to the earliest. */
  biggest: WeekVolume | null;
}

/** Weekly bars for the `weeks` weeks ending at `endDate`, with a trailing average that never starts short. */
export function volumeWindow(activities: readonly VolumeRun[], endDate: Date, weeks: number, window = 4): VolumeWindow {
  const lead = window - 1;
  const series = weeklyVolume(activities, endDate, weeks + lead);
  const bars = series.slice(lead);
  let biggest: WeekVolume | null = null;
  for (const w of bars) if (w.km > 0 && (!biggest || w.km > biggest.km)) biggest = w;
  return { weeks: bars, ramp: rollingKm(series, window).slice(lead), biggest };
}

/** Mean km of each week and the up to `window - 1` weeks before it. */
export function rollingKm(series: readonly WeekVolume[], window = 4): number[] {
  return series.map((_, i) => {
    const slice = series.slice(Math.max(0, i - window + 1), i + 1);
    return slice.reduce((s, w) => s + w.km, 0) / slice.length;
  });
}

/** Fraction of total km that came from each week's longest run. */
export function longRunShare(series: readonly WeekVolume[]): number | null {
  let km = 0;
  let longKm = 0;
  for (const w of series) {
    km += w.km;
    longKm += w.longRunKm;
  }
  return km > 0 ? longKm / km : null;
}

function biggestBy(
  activities: readonly VolumeRun[],
  keyOf: (date: Date) => string,
  labelOf: (date: Date) => string,
): Biggest | null {
  const totals = new Map<string, { label: string; km: number }>();
  for (const a of activities) {
    const d = parseLocalDate(a.date);
    const key = keyOf(d);
    const t = totals.get(key);
    if (t) t.km += a.distance;
    else totals.set(key, { label: labelOf(d), km: a.distance });
  }
  let best: Biggest | null = null;
  const byKey = [...totals].sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [key, t] of byKey) {
    if (t.km > 0 && (!best || t.km > best.km)) best = { key, label: t.label, km: t.km };
  }
  return best;
}

function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

/** ISO week with the most km; ties go to the earliest week. */
export function biggestWeek(activities: readonly VolumeRun[]): Biggest | null {
  return biggestBy(
    activities,
    (d) => {
      const w = weekKeyFor(d);
      return `${w.isoYear}-W${pad2(w.isoWeek)}`;
    },
    (d) => labelWeek(weekKeyFor(d)),
  );
}

/** Calendar month with the most km; ties go to the earliest month. */
export function biggestMonth(activities: readonly VolumeRun[]): Biggest | null {
  return biggestBy(
    activities,
    (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`,
    (d) => `${MONTHS[d.getMonth()]} ${d.getFullYear()}`,
  );
}
