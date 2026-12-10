import type { Activity } from '../data/models';
import type { CatalogStamp } from '../state/useStamps';
import type { BestEffort } from '../services/bestEfforts';
import { countContinents } from '../design/worldGeometry';
import { biggestMonth, biggestWeek, type Biggest } from '../analytics/volume';
import { punchCard, SLOTS, type PunchCard, type SlotId } from '../analytics/punchcard';
import { computeStreaks } from '../analytics/streaks';
import { parseLocalDate, startOfIsoWeek, trailingWeeks, weekIndexer } from '../analytics/week';

export interface YearStats {
  totalKm: number;
  totalRuns: number;
  totalSec: number;
  newCities: number;
  countries: number;
  continents: number;
  longestRunKm: number;
  longestRunDate: string | null;
}

type YearRun = Pick<Activity, 'date' | 'distance' | 'seconds'>;
type PlacedRun = Pick<Activity, 'date' | 'distance' | 'city' | 'country'>;

export function runsInYear<T extends { date: string }>(rows: readonly T[], year: number): T[] {
  const prefix = `${year}-`;
  return rows.filter((r) => r.date.startsWith(prefix));
}

/** Merge key for a city name: case, padding, and inner whitespace don't split a city. */
export function cityKey(city: string): string {
  return city.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function computeYearStats(activities: Activity[], _earned: CatalogStamp[], year: number): YearStats {
  const yearRuns = runsInYear(activities, year);
  let totalKm = 0;
  let totalSec = 0;
  let longestRunKm = 0;
  let longestRunDate: string | null = null;
  const cities = new Set<string>();
  const countries = new Set<string>();
  for (const r of yearRuns) {
    totalKm += r.distance;
    totalSec += r.seconds;
    if (r.distance > longestRunKm) {
      longestRunKm = r.distance;
      longestRunDate = r.date;
    }
    const city = cityKey(r.city ?? '');
    if (city) cities.add(city);
    if (r.country?.trim()) countries.add(r.country.trim());
  }
  return {
    totalKm,
    totalRuns: yearRuns.length,
    totalSec,
    newCities: cities.size,
    countries: countries.size,
    continents: countContinents([...countries]),
    longestRunKm,
    longestRunDate,
  };
}

export function filterEarnedInYear(earned: CatalogStamp[], year: number): CatalogStamp[] {
  const prefix = `${year}-`;
  return earned.filter((s) => s.earnedAt?.startsWith(prefix));
}

/** Km per calendar month of `year`, January first. */
export function monthlyKm(activities: readonly YearRun[], year: number): number[] {
  const out = new Array<number>(12).fill(0);
  for (const r of runsInYear(activities, year)) out[Number(r.date.slice(5, 7)) - 1] += r.distance;
  return out;
}

/** One flag per Monday-start week of `year` up to `today`, set when a run in `year` fell in it. */
export function weeksRun(activities: readonly { date: string }[], year: number, today: Date): boolean[] {
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (todayMidnight < jan1) return [];
  const lastDay = todayMidnight < dec31 ? todayMidnight : dec31;
  // Round, not floor: a DST change makes the span an hour off whole weeks.
  const count = Math.round((startOfIsoWeek(lastDay).getTime() - startOfIsoWeek(jan1).getTime()) / (7 * 86_400_000)) + 1;
  const weeks = trailingWeeks(lastDay, count);
  const indexOf = weekIndexer(weeks);
  const flags = new Array<boolean>(count).fill(false);
  for (const r of runsInYear(activities, year)) {
    const i = indexOf(r.date);
    if (i >= 0) flags[i] = true;
  }
  return flags;
}

export interface CityKm {
  key: string;
  city: string;
  country: string;
  km: number;
  runs: number;
}

/** Km per city in `year`, most km first; the first spelling seen labels the city. */
export function kmByCity(activities: readonly PlacedRun[], year: number): CityKm[] {
  const byKey = new Map<string, CityKm>();
  for (const r of runsInYear(activities, year)) {
    const key = cityKey(r.city ?? '');
    if (!key) continue;
    const entry = byKey.get(key);
    if (entry) {
      entry.km += r.distance;
      entry.runs += 1;
      if (!entry.country) entry.country = r.country?.trim() ?? '';
    } else {
      byKey.set(key, {
        key,
        city: r.city.trim().replace(/\s+/g, ' '),
        country: r.country?.trim() ?? '',
        km: r.distance,
        runs: 1,
      });
    }
  }
  return [...byKey.values()].sort((a, b) => b.km - a.km || (a.key < b.key ? -1 : 1));
}

export interface Totals {
  km: number;
  runs: number;
  seconds: number;
}

export interface YearOverYear {
  current: Totals;
  previous: Totals;
  /** MM-DD both years are cut at while `year` is still running; null for whole years. */
  through: string | null;
}

function totalsOf(runs: readonly YearRun[]): Totals {
  let km = 0;
  let seconds = 0;
  for (const r of runs) {
    km += r.distance;
    seconds += r.seconds;
  }
  return { km, runs: runs.length, seconds };
}

// While `year` is still running both years stop at today's date, so a
// December recap isn't measured against a whole year it hasn't had yet.
export function yearOverYear(activities: readonly YearRun[], year: number, today: Date): YearOverYear | null {
  const inProgress = today.getFullYear() === year;
  const through = inProgress
    ? `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    : null;
  const within = (r: YearRun) => through === null || r.date.slice(5) <= through;
  const previous = totalsOf(runsInYear(activities, year - 1).filter(within));
  if (previous.runs === 0) return null;
  return { current: totalsOf(runsInYear(activities, year).filter(within)), previous, through };
}

/** Bests from `efforts` first set in `year` (local time), shortest distance first. */
export function recordsInYear(efforts: readonly BestEffort[], year: number): BestEffort[] {
  return efforts
    .filter((e) => new Date(e.achievedAt).getFullYear() === year)
    .sort((a, b) => a.distanceM - b.distanceM);
}

export type RhythmPeak = NonNullable<PunchCard['peak']>;

/** The punch-card peak when it reads as a habit: 3+ runs and 25% clear of the next cell. */
export function clearPeak(card: PunchCard): RhythmPeak | null {
  const { peak } = card;
  if (!peak || peak.count < 3) return null;
  let runnerUp = 0;
  card.grid.forEach((row, weekday) =>
    row.forEach((count, slot) => {
      const isPeak = weekday === peak.weekday && SLOTS[slot].id === peak.slot;
      if (!isPeak && count > runnerUp) runnerUp = count;
    }),
  );
  return peak.count >= runnerUp * 1.25 ? peak : null;
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

const SLOT_PHRASE: Record<SlotId, string> = {
  early: 'before 7',
  morning: 'before 9',
  lateMorning: 'mid-morning',
  midday: 'afternoons',
  evening: 'early evening',
  night: 'after dark',
};

/** "Saturday, before 7." */
export function peakPhrase(peak: RhythmPeak): string {
  return `${WEEKDAYS[peak.weekday]}, ${SLOT_PHRASE[peak.slot]}.`;
}

export interface YearRecap {
  year: number;
  stats: YearStats;
  monthlyKm: number[];
  biggestMonth: Biggest | null;
  punch: PunchCard;
  weeks: boolean[];
  longestStreak: number;
  biggestWeek: Biggest | null;
  cities: CityKm[];
  records: BestEffort[];
  vsLastYear: YearOverYear | null;
}

export function computeYearRecap(
  activities: Activity[],
  earned: CatalogStamp[],
  efforts: readonly BestEffort[],
  year: number,
  today: Date,
): YearRecap {
  const runs = runsInYear(activities, year);
  return {
    year,
    stats: computeYearStats(activities, earned, year),
    monthlyKm: monthlyKm(runs, year),
    biggestMonth: biggestMonth(runs),
    punch: punchCard(runs),
    weeks: weeksRun(runs, year, today),
    longestStreak: computeStreaks(runs, today).longest,
    biggestWeek: biggestWeek(runs),
    cities: kmByCity(runs, year),
    records: recordsInYear(efforts, year),
    vsLastYear: yearOverYear(activities, year, today),
  };
}

export const RECAP_PANELS = [
  'cover',
  'tally',
  'months',
  'rhythm',
  'consistency',
  'places',
  'records',
  'topRun',
  'stamps',
  'vsLastYear',
  'sealed',
] as const;

export type RecapPanel = (typeof RECAP_PANELS)[number];

const always = () => true;
const hasRuns = (r: YearRecap) => r.stats.totalRuns > 0;

// Panels with their own empty state stay in a year without runs.
const SHOWS: Record<RecapPanel, (r: YearRecap) => boolean> = {
  cover: always,
  tally: always,
  months: hasRuns,
  rhythm: hasRuns,
  consistency: hasRuns,
  places: (r) => r.cities.length > 0,
  records: (r) => r.records.length > 0,
  topRun: always,
  stamps: always,
  vsLastYear: (r) => r.vsLastYear !== null,
  sealed: always,
};

export function recapPanels(recap: YearRecap): RecapPanel[] {
  return RECAP_PANELS.filter((kind) => SHOWS[kind](recap));
}

// Canonical recap distance format — hero numerals: 1 decimal under 100,
// integer at/above. Shared by the on-screen recap and the exported card so
// the same year reads identically on both.
export function fmtRecapDist(km: number, units: 'km' | 'mi'): string {
  const v = units === 'mi' ? km / 1.609 : km;
  if (!Number.isFinite(v)) return '0';
  if (v >= 100) return v.toFixed(0);
  return v.toFixed(1).replace(/\.0$/, '');
}
