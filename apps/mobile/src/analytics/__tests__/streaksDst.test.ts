import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeStreaks } from '../streaks';

const originalTz = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/New_York'; });
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe('streaks across DST', () => {
  it('keeps a streak unbroken over spring-forward', () => {
    const rows = ['2026-03-07', '2026-03-08', '2026-03-09'].map((date) => ({ date }));
    expect(computeStreaks(rows, new Date(2026, 2, 9))).toEqual({ current: 3, longest: 3 });
  });

  it('keeps a streak unbroken over fall-back', () => {
    const rows = ['2026-10-31', '2026-11-01', '2026-11-02'].map((date) => ({ date }));
    expect(computeStreaks(rows, new Date(2026, 10, 2))).toEqual({ current: 3, longest: 3 });
  });
});
