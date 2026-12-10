import { describe, expect, it } from 'vitest';
import { biggestMonth, biggestWeek, longRunShare, rampPct, rollingKm, volumeWindow, weeklyVolume, type WeekVolume } from '../volume';
import { weekKeyFor } from '../week';

function run(date: string, distance: number, seconds = distance * 330) {
  return { date, distance, seconds };
}

function series(kms: number[], longRunKm: number[] = kms): WeekVolume[] {
  return kms.map((km, i) => ({
    weekKey: weekKeyFor(new Date(2026, 0, 5 + i * 7)),
    km,
    runs: km > 0 ? 1 : 0,
    longRunKm: longRunKm[i],
    seconds: km * 330,
  }));
}

describe('weeklyVolume', () => {
  it('returns a contiguous oldest-first series including empty weeks', () => {
    // 2026-05-13 is a Wednesday in W20 (May 11 – 17).
    const out = weeklyVolume([run('2026-04-21', 8)], new Date(2026, 4, 13), 4);
    expect(out.map((w) => w.weekKey.isoWeek)).toEqual([17, 18, 19, 20]);
    expect(out.map((w) => w.weekKey.start.getDate())).toEqual([20, 27, 4, 11]);
    expect(out.map((w) => w.km)).toEqual([8, 0, 0, 0]);
    expect(out[1]).toMatchObject({ runs: 0, longRunKm: 0, seconds: 0 });
  });

  it('puts Sunday in the same week as Monday and the next Monday in the next week', () => {
    const out = weeklyVolume(
      [run('2026-05-11', 5), run('2026-05-17', 21), run('2026-05-18', 7)],
      new Date(2026, 4, 18),
      2,
    );
    expect(out.map((w) => w.km)).toEqual([26, 7]);
    expect(out.map((w) => w.runs)).toEqual([2, 1]);
  });

  it('drops runs outside the window', () => {
    const out = weeklyVolume(
      [run('2026-05-03', 10), run('2026-05-04', 6), run('2026-05-18', 9)],
      new Date(2026, 4, 13),
      2,
    );
    expect(out.map((w) => w.km)).toEqual([6, 0]);
  });

  it('tracks the longest single run, not the sum, and totals seconds', () => {
    const out = weeklyVolume(
      [run('2026-05-11', 5, 1500), run('2026-05-14', 12, 4000), run('2026-05-16', 8, 2600)],
      new Date(2026, 4, 17),
      1,
    );
    expect(out[0]).toMatchObject({ km: 25, runs: 3, longRunKm: 12, seconds: 8100 });
  });

  it('buckets across the ISO year boundary', () => {
    // 2027-01-01 is a Friday in ISO week 2026-W53 (Dec 28 – Jan 3).
    const out = weeklyVolume([run('2027-01-01', 10), run('2027-01-04', 4)], new Date(2027, 0, 6), 2);
    expect(out.map((w) => `${w.weekKey.isoYear}-W${w.weekKey.isoWeek}`)).toEqual(['2026-W53', '2027-W1']);
    expect(out.map((w) => w.km)).toEqual([10, 4]);
  });
});

describe('rampPct', () => {
  it('is positive when the last week is above the trailing mean', () => {
    expect(rampPct(series([10, 10, 10, 10, 15]))).toBeCloseTo(50);
  });

  it('is negative when the last week is below the trailing mean', () => {
    expect(rampPct(series([20, 20, 20, 20, 15]))).toBeCloseTo(-25);
  });

  it('averages only the `window` weeks before the last', () => {
    // Window 2 baseline = (10 + 30) / 2 = 20; the leading 100 is ignored.
    expect(rampPct(series([100, 10, 30, 30]), 2)).toBeCloseTo(50);
  });

  it('returns null when the baseline is zero', () => {
    expect(rampPct(series([0, 0, 0, 0, 12]))).toBeNull();
  });

  it('returns null when the series is shorter than window + 1', () => {
    expect(rampPct(series([10, 10, 10, 12]))).toBeNull();
  });
});

describe('longRunShare', () => {
  it('divides summed long runs by summed km', () => {
    expect(longRunShare(series([20, 30], [10, 12]))).toBeCloseTo(22 / 50);
  });

  it('returns null with no km', () => {
    expect(longRunShare(series([0, 0]))).toBeNull();
    expect(longRunShare([])).toBeNull();
  });
});

describe('biggestWeek', () => {
  it('sums by ISO week and labels it', () => {
    const best = biggestWeek([run('2026-05-11', 10), run('2026-05-17', 15), run('2026-05-18', 20)]);
    expect(best).toEqual({ key: '2026-W20', label: 'W20 · May 11 – 17', km: 25 });
  });

  it('breaks ties toward the earliest week', () => {
    const best = biggestWeek([run('2026-06-01', 10), run('2026-05-11', 10)]);
    expect(best?.key).toBe('2026-W20');
  });

  it('returns null with no runs', () => {
    expect(biggestWeek([])).toBeNull();
  });
});

describe('biggestMonth', () => {
  it('sums by calendar month', () => {
    const best = biggestMonth([run('2026-04-30', 30), run('2026-05-01', 20), run('2026-05-31', 15)]);
    expect(best).toEqual({ key: '2026-05', label: 'May 2026', km: 35 });
  });

  it('returns null with no runs', () => {
    expect(biggestMonth([])).toBeNull();
  });
});

describe('volumeWindow', () => {
  // Week starts: Apr 20, Apr 27, May 4, May 11 (W17–W20); the window is the last two.
  const runs = [run('2026-04-21', 40), run('2026-04-28', 20), run('2026-05-05', 8), run('2026-05-12', 12)];

  it('returns only the window weeks as bars', () => {
    const w = volumeWindow(runs, new Date(2026, 4, 13), 2);
    expect(w.weeks.map((x) => x.weekKey.isoWeek)).toEqual([19, 20]);
    expect(w.weeks.map((x) => x.km)).toEqual([8, 12]);
  });

  it('averages each bar with the weeks before the window, not a shortened run of bars', () => {
    const w = volumeWindow(runs, new Date(2026, 4, 13), 2);
    // W19 = (0 + 40 + 20 + 8) / 4 and W20 = (40 + 20 + 8 + 12) / 4; W16 is empty.
    expect(w.ramp).toEqual([17, 20]);
  });

  it('picks the biggest week from the bars, ignoring a bigger week before the window', () => {
    const w = volumeWindow(runs, new Date(2026, 4, 13), 2);
    expect(w.biggest?.km).toBe(12);
    expect(volumeWindow([], new Date(2026, 4, 13), 2).biggest).toBeNull();
  });
});

describe('rollingKm', () => {
  it('averages each week with the weeks before it, up to the window', () => {
    expect(rollingKm(series([10, 20, 30, 40, 50]), 4)).toEqual([10, 15, 20, 25, 35]);
  });

  it('returns one value per week and nothing for an empty series', () => {
    expect(rollingKm(series([8]), 4)).toEqual([8]);
    expect(rollingKm([], 4)).toEqual([]);
  });
});
