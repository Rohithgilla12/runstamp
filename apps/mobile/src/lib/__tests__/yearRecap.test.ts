import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  clearPeak,
  computeYearRecap,
  computeYearStats,
  kmByCity,
  monthlyKm,
  peakPhrase,
  recapPanels,
  recordsInYear,
  weeksRun,
  yearOverYear,
} from '../yearStats';
import { punchCard } from '../../analytics/punchcard';
import type { Activity } from '../../data/models';
import type { BestEffort } from '../../services/bestEfforts';

function run(date: string, distance: number, opts: Partial<Activity> = {}): Activity {
  return {
    id: date + distance + (opts.city ?? ''), date, day: 'Mon', time: opts.time ?? '06:00', title: 't',
    place: '', city: opts.city ?? '', country: opts.country ?? '',
    distance, seconds: opts.seconds ?? distance * 300, elev: 0,
    pace: 300, avgHr: 0, maxHr: 0, cal: 0, weather: { t: 0, w: '', icon: 'clear' },
    kind: 'easy', ...opts,
  } as Activity;
}

function inZone(tz: string) {
  const original = process.env.TZ;
  beforeAll(() => { process.env.TZ = tz; });
  afterAll(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });
}

const effort = (label: string, distanceM: number, achievedAt: string): BestEffort => ({
  label, distanceM, achievedAt, timeSeconds: distanceM / 4, activityId: label,
});

describe('monthlyKm', () => {
  // West of UTC, parsing '2026-01-01' as a UTC instant lands on 31 Dec.
  inZone('America/New_York');

  it('puts 1 Jan in January and 31 Dec in December, and drops the neighbouring years', () => {
    const months = monthlyKm(
      [run('2025-12-31', 5), run('2026-01-01', 10), run('2026-12-31', 7), run('2027-01-01', 3)],
      2026,
    );
    expect(months).toEqual([10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7]);
  });
});

describe('weeksRun', () => {
  inZone('America/New_York');

  it('spans all 53 weeks of 2026 and flags the week-53 run once', () => {
    const flags = weeksRun(
      [run('2025-12-30', 5), run('2026-01-01', 5), run('2026-12-31', 5), run('2027-01-02', 5)],
      2026,
      new Date(2026, 11, 31),
    );
    expect(flags).toHaveLength(53);
    expect(flags.filter(Boolean)).toHaveLength(2);
    expect(flags[0]).toBe(true);
    expect(flags[52]).toBe(true);
  });

  it('does not count a run from the old year in the week that opens the new one', () => {
    expect(weeksRun([run('2026-12-29', 5)], 2027, new Date(2027, 0, 2))).toEqual([false]);
    expect(weeksRun([run('2027-01-02', 5)], 2027, new Date(2027, 0, 2))).toEqual([true]);
  });

  it('keeps 30 Dec 2024 apart from the first week of 2024 although both are ISO week 1', () => {
    const flags = weeksRun([run('2024-01-03', 5), run('2024-12-30', 5)], 2024, new Date(2025, 0, 10));
    expect(flags).toHaveLength(53);
    expect(flags.filter(Boolean)).toHaveLength(2);
  });

  it('stops at the current week mid-year, across a DST change', () => {
    const flags = weeksRun([run('2026-03-10', 5), run('2026-04-01', 5)], 2026, new Date(2026, 2, 15));
    expect(flags).toHaveLength(11);
    expect(flags.filter(Boolean)).toHaveLength(1);
    expect(flags[10]).toBe(true);
  });

  it('is empty before the year starts', () => {
    expect(weeksRun([], 2026, new Date(2025, 11, 31))).toEqual([]);
  });
});

describe('kmByCity', () => {
  const acts = [
    run('2026-02-01', 10, { city: 'Bengaluru', country: 'India' }),
    run('2026-02-02', 5, { city: ' bengaluru ' }),
    run('2026-02-03', 8, { city: 'BENGALURU' }),
    run('2026-03-01', 12, { city: 'New  York', country: 'USA' }),
    run('2026-03-02', 9, { city: 'new york' }),
    run('2026-03-03', 4, { city: '   ' }),
    run('2025-12-31', 50, { city: 'Lisbon' }),
  ];

  it('merges a city across case and whitespace, most km first', () => {
    expect(kmByCity(acts, 2026).map(({ city, km, runs }) => ({ city, km, runs }))).toEqual([
      { city: 'Bengaluru', km: 23, runs: 3 },
      { city: 'New York', km: 21, runs: 2 },
    ]);
  });

  it('agrees with the tally city count', () => {
    expect(computeYearStats(acts, [], 2026).newCities).toBe(2);
  });
});

describe('yearOverYear', () => {
  const acts = [
    run('2025-03-01', 10, { seconds: 3000 }),
    run('2025-07-01', 20, { seconds: 6000 }),
    run('2025-12-31', 6, { seconds: 1800 }),
    run('2026-01-01', 15, { seconds: 4500 }),
  ];

  it('cuts both years at today while the year is running', () => {
    expect(yearOverYear(acts, 2026, new Date(2026, 5, 30))).toEqual({
      current: { km: 15, runs: 1, seconds: 4500 },
      previous: { km: 10, runs: 1, seconds: 3000 },
      through: '06-30',
    });
  });

  it('counts 31 Dec in the old year and 1 Jan in the new one', () => {
    const yoy = yearOverYear(acts, 2026, new Date(2026, 11, 31));
    expect(yoy?.previous).toEqual({ km: 36, runs: 3, seconds: 10800 });
    expect(yoy?.current.runs).toBe(1);
  });

  it('compares whole years once the year is over', () => {
    expect(yearOverYear(acts, 2026, new Date(2027, 0, 5))?.through).toBeNull();
  });

  it('is null when the previous window has no runs', () => {
    expect(yearOverYear([run('2026-02-01', 5)], 2026, new Date(2026, 11, 1))).toBeNull();
    expect(yearOverYear([run('2025-08-01', 5)], 2026, new Date(2026, 1, 1))).toBeNull();
  });
});

describe('recordsInYear', () => {
  // Bests arrive as UTC instants; a runner in India sets 1 Jan PRs at 2025-12-31T20:00Z.
  inZone('Asia/Kolkata');

  it('assigns a best to the local year it was run in, shortest first', () => {
    const efforts = [
      effort('10K', 10000, '2026-06-01T01:00:00Z'),
      effort('5K', 5000, '2025-12-31T20:00:00Z'),
      effort('Half', 21097, '2026-12-31T19:00:00Z'),
      effort('1K', 1000, '2025-06-01T01:00:00Z'),
    ];
    expect(recordsInYear(efforts, 2026).map((e) => e.label)).toEqual(['5K', '10K']);
  });
});

describe('clearPeak', () => {
  const saturdays = ['2026-12-05', '2026-12-12', '2026-12-19'];

  it('names a peak that stands out', () => {
    const card = punchCard([...saturdays.map((d) => run(d, 5)), run('2026-12-07', 5, { time: '18:00' })]);
    const peak = clearPeak(card);
    expect(peak).toEqual({ weekday: 5, slot: 'early', count: 3 });
    expect(peak && peakPhrase(peak)).toBe('Saturday, before 7.');
  });

  it('finds no peak in a tie or a thin year', () => {
    const tuesdays = ['2026-12-01', '2026-12-08', '2026-12-15'].map((d) => run(d, 5, { time: '18:30' }));
    expect(clearPeak(punchCard([...saturdays.map((d) => run(d, 5)), ...tuesdays]))).toBeNull();
    expect(clearPeak(punchCard(saturdays.slice(0, 2).map((d) => run(d, 5))))).toBeNull();
  });
});

describe('recapPanels', () => {
  const today = new Date(2026, 11, 10);

  it('keeps only the panels with their own empty state in a year without runs', () => {
    expect(recapPanels(computeYearRecap([], [], [], 2026, today))).toEqual(['cover', 'tally', 'topRun', 'stamps', 'sealed']);
  });

  it('skips places, records, and year-over-year when their data is missing', () => {
    const recap = computeYearRecap([run('2026-04-01', 10)], [], [], 2026, today);
    expect(recapPanels(recap)).toEqual(['cover', 'tally', 'months', 'rhythm', 'consistency', 'topRun', 'stamps', 'sealed']);
  });

  it('shows every panel in order when the year has it all', () => {
    const recap = computeYearRecap(
      [run('2025-04-01', 8), run('2026-04-01', 10, { city: 'Lisbon' })],
      [],
      [effort('5K', 5000, '2026-04-01T07:00:00Z')],
      2026,
      today,
    );
    expect(recapPanels(recap)).toEqual([
      'cover', 'tally', 'months', 'rhythm', 'consistency', 'places', 'records', 'topRun', 'stamps', 'vsLastYear', 'sealed',
    ]);
  });
});
