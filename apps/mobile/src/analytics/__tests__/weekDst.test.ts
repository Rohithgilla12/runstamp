import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { stepWeek, trailingWeeks, weekKeyFor } from '../week';

// Node re-reads TZ on assignment, so this file runs under a zone with DST.
const originalTz = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/New_York'; });
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe('week helpers across DST', () => {
  it('steps back one week across spring-forward', () => {
    // US DST began Sun 2026-03-08; the week after starts Mon 03-09.
    const prev = stepWeek(weekKeyFor(new Date(2026, 2, 10)), -1);
    expect(prev.start.getMonth()).toBe(2);
    expect(prev.start.getDate()).toBe(2);
  });

  it('steps forward one week across fall-back', () => {
    // US DST ended Sun 2026-11-01; the week before starts Mon 10-26.
    const next = stepWeek(weekKeyFor(new Date(2026, 9, 28)), 1);
    expect(next.start.getMonth()).toBe(10);
    expect(next.start.getDate()).toBe(2);
  });

  it('lists contiguous Mondays across spring-forward', () => {
    const starts = trailingWeeks(new Date(2026, 2, 18), 4).map((w) => w.start.getDate());
    expect(starts).toEqual([23, 2, 9, 16]);
  });

  it('ends the week on Sunday 23:59 local in a DST week', () => {
    const k = weekKeyFor(new Date(2026, 2, 4));
    expect(k.end.getDay()).toBe(0);
    expect(k.end.getDate()).toBe(8);
    expect(k.end.getHours()).toBe(23);
  });
});
