import { describe, expect, it } from 'vitest';
import { availableDistances, cityCode, cityRecords, runningBest, type DatedEffort } from '../prProgression';

function effort(achievedAt: string, timeSeconds: number, city = 'Hyderabad', distanceM = 10000, country = 'India'): DatedEffort {
  return { distanceM, timeSeconds, achievedAt: `${achievedAt}T06:00:00Z`, activityId: `${achievedAt}-${distanceM}`, city, country };
}

describe('runningBest', () => {
  it('keeps only the efforts that beat every earlier one', () => {
    const steps = runningBest(
      [effort('2025-01-05', 2820), effort('2025-02-01', 2900), effort('2025-03-01', 2730), effort('2025-04-01', 2760), effort('2025-05-01', 2650)],
      10000,
    );
    expect(steps.map((s) => s.timeSeconds)).toEqual([2820, 2730, 2650]);
  });

  it('does not count a tie as a new PR', () => {
    const steps = runningBest([effort('2025-01-05', 2700), effort('2025-02-01', 2700)], 10000);
    expect(steps.map((s) => s.achievedAt)).toEqual(['2025-01-05T06:00:00Z']);
  });

  it('orders by date even when the input is not oldest first', () => {
    const steps = runningBest([effort('2025-03-01', 2600), effort('2025-01-05', 2800)], 10000);
    expect(steps.map((s) => s.timeSeconds)).toEqual([2800, 2600]);
  });

  it('ignores efforts at other distances', () => {
    expect(runningBest([effort('2025-01-05', 1200, 'Goa', 5000)], 10000)).toEqual([]);
  });
});

describe('cityRecords', () => {
  const efforts = [
    effort('2025-01-05', 2820, 'Hyderabad'),
    effort('2025-02-01', 2560, 'Bengaluru'),
    effort('2025-03-01', 2470, 'Hyderabad'),
    effort('2025-04-01', 2700, 'Goa'),
    effort('2025-05-01', 2500, ''),
    effort('2025-06-01', 1300, 'Goa', 5000),
  ];

  it('keeps the best effort per city, fastest city first', () => {
    const recs = cityRecords(efforts, 10000);
    expect(recs.map((r) => [r.city, r.timeSeconds])).toEqual([
      ['Hyderabad', 2470],
      ['Bengaluru', 2560],
      ['Goa', 2700],
    ]);
  });

  it('counts every effort in the city and dates the record to the best one', () => {
    const hyd = cityRecords(efforts, 10000)[0];
    expect(hyd.efforts).toBe(2);
    expect(hyd.achievedAt).toBe('2025-03-01T06:00:00Z');
    expect(hyd.activityId).toBe('2025-03-01-10000');
  });

  it('separates same-named cities in different countries', () => {
    const recs = cityRecords([effort('2025-01-05', 2800, 'Perth', 10000, 'Australia'), effort('2025-02-01', 2900, 'Perth', 10000, 'United Kingdom')], 10000);
    expect(recs.map((r) => r.country)).toEqual(['Australia', 'United Kingdom']);
  });

  it('leaves out efforts with no city', () => {
    expect(cityRecords(efforts, 10000).some((r) => r.city === '')).toBe(false);
  });
});

describe('availableDistances', () => {
  it('lists distances with efforts in PR order', () => {
    expect(availableDistances([effort('2025-01-05', 2800), effort('2025-01-05', 1300, 'Goa', 5000)])).toEqual([5000, 10000]);
  });
});

describe('cityCode', () => {
  it('takes the first three letters, uppercased', () => {
    expect(cityCode('Hyderabad')).toBe('HYD');
    expect(cityCode('St. Louis')).toBe('STL');
    expect(cityCode('Zürich')).toBe('ZÜR');
  });
});
