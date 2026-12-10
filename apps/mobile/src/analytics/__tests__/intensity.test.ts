import { describe, expect, it } from 'vitest';
import { easyShare, INTENSITY_METHOD_NOTE, weeklyIntensity, type WeekIntensity } from '../intensity';
import { weekKeyFor } from '../week';

// hrMax 190 / resting 60: Z2 < 151, Z3 < 164, Z4 < 177.
const HR_MAX = 190;
const HR_REST = 60;
const run = (date: string, avgHr: number, seconds: number) => ({ date, avgHr, seconds });

function week(easy: number, seconds: number, i = 0): WeekIntensity {
  return { weekKey: weekKeyFor(new Date(2026, 4, 4 + 7 * i)), easy, moderate: 0, hard: 1 - easy, seconds };
}

describe('weeklyIntensity', () => {
  it('weights zone bands by seconds', () => {
    const out = weeklyIntensity(
      [run('2026-05-11', 140, 3600), run('2026-05-13', 155, 1200), run('2026-05-16', 175, 1200)],
      new Date(2026, 4, 17),
      1,
      HR_MAX,
      HR_REST,
    );
    expect(out[0].easy).toBeCloseTo(0.6);
    expect(out[0].moderate).toBeCloseTo(0.2);
    expect(out[0].hard).toBeCloseTo(0.2);
    expect(out[0].seconds).toBe(6000);
  });

  it('leaves runs without HR out of the fractions and the seconds', () => {
    const out = weeklyIntensity(
      [run('2026-05-11', 140, 1800), run('2026-05-12', 0, 7200)],
      new Date(2026, 4, 17),
      1,
      HR_MAX,
      HR_REST,
    );
    expect(out[0]).toMatchObject({ easy: 1, moderate: 0, hard: 0, seconds: 1800 });
  });

  it('returns all zeros, not NaN, for a week with no HR runs', () => {
    const out = weeklyIntensity([run('2026-05-11', 0, 3600)], new Date(2026, 4, 17), 2, HR_MAX, HR_REST);
    for (const w of out) expect(w).toMatchObject({ easy: 0, moderate: 0, hard: 0, seconds: 0 });
  });

  it('buckets by ISO week, oldest first, with Sunday closing the week', () => {
    const out = weeklyIntensity(
      [run('2026-05-10', 175, 1000), run('2026-05-11', 140, 1000)],
      new Date(2026, 4, 13),
      2,
      HR_MAX,
      HR_REST,
    );
    expect(out.map((w) => w.weekKey.isoWeek)).toEqual([19, 20]);
    expect(out.map((w) => w.hard)).toEqual([1, 0]);
    expect(out.map((w) => w.easy)).toEqual([0, 1]);
  });
});

describe('easyShare', () => {
  it('weights weeks by seconds rather than averaging fractions', () => {
    expect(easyShare([week(1, 1000, 0), week(0, 3000, 1)])).toBeCloseTo(0.25);
  });

  it('only looks at the last `lastWeeks` weeks', () => {
    const s = [week(0, 5000, 0), week(1, 1000, 1), week(1, 1000, 2)];
    expect(easyShare(s, 2)).toBe(1);
  });

  it('returns null when no week has HR runs', () => {
    expect(easyShare([week(0, 0, 0), week(0, 0, 1)])).toBeNull();
    expect(easyShare([])).toBeNull();
  });
});

describe('INTENSITY_METHOD_NOTE', () => {
  it('names average heart rate as the basis', () => {
    expect(INTENSITY_METHOD_NOTE).toMatch(/average heart rate/);
  });
});
