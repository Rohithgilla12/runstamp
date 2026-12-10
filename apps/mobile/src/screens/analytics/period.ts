import type { Activity } from '../../data/models';
import type { Period } from '../../analytics/compare';
import { filterByWeek, labelWeek, parseLocalDate, startOfIsoWeek, stepWeek, weekKeyFor, type WeekKey } from '../../analytics/week';

export type Scope = 'week' | 'month' | 'year' | 'all';

export interface Aggregate {
  totalKm: number;
  runs: number;
  totalSec: number;
  elevM: number;
}

export const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'] as const;

export function aggregate(rows: Activity[]): Aggregate {
  let totalKm = 0, runs = 0, totalSec = 0, elevM = 0;
  for (const a of rows) {
    totalKm += a.distance;
    runs += 1;
    totalSec += a.seconds;
    elevM += a.elev;
  }
  return { totalKm, runs, totalSec, elevM };
}

export function filterByScope(rows: Activity[], scope: Scope, year: number, month: number, week: WeekKey): Activity[] {
  if (scope === 'all') return rows;
  if (scope === 'year') {
    return rows.filter((a) => parseLocalDate(a.date).getFullYear() === year);
  }
  if (scope === 'month') {
    return rows.filter((a) => {
      const d = parseLocalDate(a.date);
      return d.getFullYear() === year && d.getMonth() === month - 1;
    });
  }
  return filterByWeek(rows, week);
}

// "Wed · 14 May" — readable, runner-coded, same shape across the page.
// Single source of truth so Row and BestEffortRow can't drift again.
export function formatRowDate(d: Date, opts: { withYear: boolean } = { withYear: false }): string {
  if (Number.isNaN(d.getTime())) return '—';
  const dow = d.toLocaleDateString(undefined, { weekday: 'short' });
  const day = d.getDate();
  const mon = d.toLocaleDateString(undefined, { month: 'short' });
  const base = `${dow} · ${day} ${mon}`;
  return opts.withYear ? `${base} ${d.getFullYear()}` : base;
}

export function defaultComparePeriod(scope: Scope, year: number, month: number): Period {
  if (scope === 'year') return { kind: 'year', year: year - 1 };
  let m = month - 1;
  let y = year;
  if (m < 1) { m = 12; y -= 1; }
  return { kind: 'month', year: y, month: m };
}

export function stepComparePeriod(p: Period, dir: 1 | -1): Period {
  if (p.kind === 'year') return { kind: 'year', year: p.year + dir };
  let m = p.month + dir;
  let y = p.year;
  if (m < 1) { m = 12; y -= 1; }
  else if (m > 12) { m = 1; y += 1; }
  return { kind: 'month', year: y, month: m };
}

export function labelPeriod(p: Period): string {
  if (p.kind === 'year') return String(p.year);
  return `${MONTH_NAMES[p.month - 1]} ${p.year}`;
}

export interface VolumePeriod {
  scope: Scope;
  year: number;
  /** 1..12 */
  month: number;
  week: WeekKey;
  /** Null while compare is off; only ever set for the year and month scopes. */
  compare: Period | null;
}

export type VolumeAction =
  | { type: 'scope'; scope: Scope }
  | { type: 'step'; dir: 1 | -1 }
  | { type: 'today'; today: Date }
  | { type: 'toggleCompare' }
  | { type: 'stepCompare'; dir: 1 | -1 };

export function initialVolumePeriod(today: Date): VolumePeriod {
  return { scope: 'year', year: today.getFullYear(), month: today.getMonth() + 1, week: weekKeyFor(today), compare: null };
}

export function volumeReducer(p: VolumePeriod, action: VolumeAction): VolumePeriod {
  switch (action.type) {
    case 'scope':
      return { ...p, scope: action.scope, compare: null };
    case 'step': {
      if (p.scope === 'year') return { ...p, year: p.year + action.dir, compare: null };
      if (p.scope === 'month') {
        let month = p.month + action.dir;
        let year = p.year;
        if (month < 1) { month = 12; year -= 1; }
        else if (month > 12) { month = 1; year += 1; }
        return { ...p, year, month, compare: null };
      }
      if (p.scope === 'week') return { ...p, week: stepWeek(p.week, action.dir), compare: null };
      return p;
    }
    case 'today':
      return { ...p, year: action.today.getFullYear(), month: action.today.getMonth() + 1, week: weekKeyFor(action.today) };
    case 'toggleCompare':
      if (p.compare) return { ...p, compare: null };
      if (p.scope !== 'year' && p.scope !== 'month') return p;
      return { ...p, compare: defaultComparePeriod(p.scope, p.year, p.month) };
    case 'stepCompare':
      return p.compare ? { ...p, compare: stepComparePeriod(p.compare, action.dir) } : p;
  }
}

const MAX_ALL_TIME_WEEKS = 52;
const MS_PER_WEEK = 7 * 86_400_000;

/** ISO weeks the weekly-volume card covers for a period, ending no later than today; null for the week scope or a future period. */
export function weeklyWindow(p: VolumePeriod, firstRun: Date | null, today: Date): { end: Date; weeks: number } | null {
  if (p.scope === 'week') return null;
  const start = p.scope === 'month' ? new Date(p.year, p.month - 1, 1) : p.scope === 'year' ? new Date(p.year, 0, 1) : firstRun;
  if (!start) return null;
  const scopeEnd = p.scope === 'month' ? new Date(p.year, p.month, 0) : p.scope === 'year' ? new Date(p.year, 11, 31) : today;
  const end = scopeEnd.getTime() > today.getTime() ? today : scopeEnd;
  if (end.getTime() < start.getTime()) return null;
  // Rounding absorbs the hour a DST change adds or removes between the two Mondays.
  const weeks = Math.round((startOfIsoWeek(end).getTime() - startOfIsoWeek(start).getTime()) / MS_PER_WEEK) + 1;
  return { end, weeks: p.scope === 'all' ? Math.min(MAX_ALL_TIME_WEEKS, weeks) : weeks };
}

export function canCompare(scope: Scope): boolean {
  return scope === 'year' || scope === 'month';
}

export function isCurrentPeriod(p: VolumePeriod, today: Date): boolean {
  const w = weekKeyFor(today);
  switch (p.scope) {
    case 'year': return p.year === today.getFullYear();
    case 'month': return p.year === today.getFullYear() && p.month === today.getMonth() + 1;
    case 'week': return p.week.isoYear === w.isoYear && p.week.isoWeek === w.isoWeek;
    case 'all': return true;
  }
}

export function labelVolumePeriod(p: VolumePeriod): string {
  switch (p.scope) {
    case 'year': return String(p.year);
    case 'month': return `${MONTH_NAMES[p.month - 1]} ${p.year}`;
    case 'week': return labelWeek(p.week);
    case 'all': return 'Lifetime';
  }
}
