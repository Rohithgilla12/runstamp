import type { Activity } from '../data/models';
import { classifyAvgHr } from './hrZones';

type EfficiencyRun = Pick<Activity, 'date' | 'time' | 'distance' | 'seconds' | 'avgHr'>;

export interface EfficiencyPoint {
  date: string;
  value: number;
}

const MS_PER_DAY = 86_400_000;
const MIN_TREND_POINTS = 4;

/** Metres covered per heartbeat, or null without HR, distance, or duration. */
export function metresPerBeat(run: Pick<Activity, 'distance' | 'seconds' | 'avgHr'>): number | null {
  if (run.avgHr <= 0 || run.seconds <= 0 || run.distance <= 0) return null;
  const metresPerMinute = (run.distance * 1000) / (run.seconds / 60);
  return metresPerMinute / run.avgHr;
}

/** Metres per beat for easy-effort runs (avg HR in Z1–2), oldest first. */
export function efficiencySeries(
  activities: readonly EfficiencyRun[],
  hrMax: number,
  hrResting: number,
): EfficiencyPoint[] {
  const easy = activities.filter((a) => {
    const zone = classifyAvgHr(a.avgHr, hrMax, hrResting);
    return zone === 1 || zone === 2;
  });
  easy.sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : a.date + a.time > b.date + b.time ? 1 : 0));
  const out: EfficiencyPoint[] = [];
  for (const a of easy) {
    const value = metresPerBeat(a);
    if (value !== null) out.push({ date: a.date, value });
  }
  return out;
}

function dayNumber(y: number, monthIndex: number, d: number): number {
  return Date.UTC(y, monthIndex, d) / MS_PER_DAY;
}

export interface EfficiencyTrend {
  /** Fitted change across the window relative to the fitted start, in percent. */
  pct: number;
  /** Day offset of the window start from today (negative). */
  fromDay: number;
  /** Fitted metres per beat at the window start and at today. */
  start: number;
  end: number;
}

/** Fitted % change over the last `weeks` weeks, from a least-squares line; null under 4 points. */
export function efficiencyTrendPct(
  series: readonly EfficiencyPoint[],
  weeks = 6,
  now: Date = new Date(),
): number | null {
  return efficiencyTrend(series, weeks, now)?.pct ?? null;
}

/** Least-squares line over the last `weeks` weeks, the same fit efficiencyTrendPct reports. */
export function efficiencyTrend(
  series: readonly EfficiencyPoint[],
  weeks = 6,
  now: Date = new Date(),
): EfficiencyTrend | null {
  const span = weeks * 7;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of series) {
    const x = dayOffset(p.date, now);
    if (x <= -span || x > 0) continue;
    xs.push(x);
    ys.push(p.value);
  }
  if (xs.length < MIN_TREND_POINTS) return null;

  const n = xs.length;
  const meanX = xs.reduce((s, x) => s + x, 0) / n;
  const meanY = ys.reduce((s, y) => s + y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - meanX) ** 2;
    sxy += (xs[i] - meanX) * (ys[i] - meanY);
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const fittedStart = meanY + slope * (-span - meanX);
  if (fittedStart <= 0) return null;
  return {
    pct: ((slope * span) / fittedStart) * 100,
    fromDay: -span,
    start: fittedStart,
    end: fittedStart + slope * span,
  };
}

/** Day offset of a YYYY-MM-DD date from `now`'s calendar day (0 today, negative before). */
export function dayOffset(iso: string, now: Date): number {
  const [y, m, d] = iso.split('-').map(Number);
  return dayNumber(y, m - 1, d) - dayNumber(now.getFullYear(), now.getMonth(), now.getDate());
}
