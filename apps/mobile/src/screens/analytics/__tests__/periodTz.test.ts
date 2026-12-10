import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Activity } from '../../../data/models';
import { filterByScope } from '../period';
import { weekKeyFor } from '../../../analytics/week';

// A zone behind UTC, where new Date('YYYY-MM-DD') lands on the previous local day.
const originalTz = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/New_York'; });
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const run = (date: string) => ({ id: date, date } as Activity);

describe('filterByScope behind UTC', () => {
  it('keeps a New Year’s Day run in its own year', () => {
    const week = weekKeyFor(new Date(2026, 0, 1));
    expect(filterByScope([run('2026-01-01')], 'year', 2026, 1, week)).toHaveLength(1);
    expect(filterByScope([run('2026-01-01')], 'year', 2025, 12, week)).toHaveLength(0);
  });

  it('keeps the first of the month in its own month', () => {
    const week = weekKeyFor(new Date(2026, 4, 1));
    expect(filterByScope([run('2026-05-01')], 'month', 2026, 5, week)).toHaveLength(1);
  });
});
