import { describe, expect, it } from 'vitest';
import { initialVolumePeriod, isCurrentPeriod, labelVolumePeriod, volumeReducer, weeklyWindow, type VolumePeriod } from '../period';

const TODAY = new Date(2026, 11, 10);

function at(patch: Partial<VolumePeriod>): VolumePeriod {
  return { ...initialVolumePeriod(TODAY), ...patch };
}

describe('volumeReducer', () => {
  it('starts on the current year with compare off', () => {
    expect(initialVolumePeriod(TODAY)).toMatchObject({ scope: 'year', year: 2026, month: 12, compare: null });
  });

  it('wraps month steps across the year boundary', () => {
    const next = volumeReducer(at({ scope: 'month', month: 12 }), { type: 'step', dir: 1 });
    expect(next).toMatchObject({ year: 2027, month: 1 });
    const prev = volumeReducer(at({ scope: 'month', year: 2027, month: 1 }), { type: 'step', dir: -1 });
    expect(prev).toMatchObject({ year: 2026, month: 12 });
  });

  it('turns compare on with the previous period and off again', () => {
    const on = volumeReducer(at({ scope: 'month', month: 1, year: 2026 }), { type: 'toggleCompare' });
    expect(on.compare).toEqual({ kind: 'month', year: 2025, month: 12 });
    expect(volumeReducer(on, { type: 'toggleCompare' }).compare).toBeNull();
  });

  it('never turns compare on for the week or all scopes', () => {
    expect(volumeReducer(at({ scope: 'week' }), { type: 'toggleCompare' }).compare).toBeNull();
    expect(volumeReducer(at({ scope: 'all' }), { type: 'toggleCompare' }).compare).toBeNull();
  });

  it('drops compare when the scope changes or the primary period steps', () => {
    const on = volumeReducer(at({ scope: 'year' }), { type: 'toggleCompare' });
    expect(on.compare).toEqual({ kind: 'year', year: 2025 });
    expect(volumeReducer(on, { type: 'scope', scope: 'month' }).compare).toBeNull();
    expect(volumeReducer(on, { type: 'step', dir: -1 }).compare).toBeNull();
  });

  it('steps the compare period without touching the primary one', () => {
    const on = volumeReducer(at({ scope: 'year' }), { type: 'toggleCompare' });
    const moved = volumeReducer(on, { type: 'stepCompare', dir: -1 });
    expect(moved).toMatchObject({ year: 2026, compare: { kind: 'year', year: 2024 } });
  });
});

describe('isCurrentPeriod', () => {
  it('is true for the period containing today and false after a step', () => {
    const week = at({ scope: 'week' });
    expect(isCurrentPeriod(week, TODAY)).toBe(true);
    expect(isCurrentPeriod(volumeReducer(week, { type: 'step', dir: -1 }), TODAY)).toBe(false);
    expect(isCurrentPeriod(volumeReducer(at({ scope: 'year' }), { type: 'step', dir: -1 }), TODAY)).toBe(false);
  });
});

describe('weeklyWindow', () => {
  const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

  it('stops the current month at today', () => {
    // Dec 1 2026 is a Tuesday (week of Nov 30); Dec 10 is in the week of Dec 7.
    const w = weeklyWindow(at({ scope: 'month' }), null, TODAY);
    expect(w && ymd(w.end)).toEqual([2026, 12, 10]);
    expect(w?.weeks).toBe(2);
  });

  it('covers every ISO week a past year touches', () => {
    // 2025 runs from the week of Dec 30 2024 to the week of Dec 29 2025.
    const w = weeklyWindow(at({ scope: 'year', year: 2025 }), null, TODAY);
    expect(w && ymd(w.end)).toEqual([2025, 12, 31]);
    expect(w?.weeks).toBe(53);
  });

  it('caps all-time at 52 weeks and needs a first run', () => {
    expect(weeklyWindow(at({ scope: 'all' }), new Date(2022, 0, 3), TODAY)?.weeks).toBe(52);
    expect(weeklyWindow(at({ scope: 'all' }), new Date(2026, 10, 30), TODAY)?.weeks).toBe(2);
    expect(weeklyWindow(at({ scope: 'all' }), null, TODAY)).toBeNull();
  });

  it('is null for the week scope and for a period that has not started', () => {
    expect(weeklyWindow(at({ scope: 'week' }), null, TODAY)).toBeNull();
    expect(weeklyWindow(at({ scope: 'month', year: 2027, month: 1 }), null, TODAY)).toBeNull();
  });
});

describe('labelVolumePeriod', () => {
  it('labels each scope', () => {
    expect(labelVolumePeriod(at({ scope: 'year' }))).toBe('2026');
    expect(labelVolumePeriod(at({ scope: 'month' }))).toBe('Dec 2026');
    expect(labelVolumePeriod(at({ scope: 'all' }))).toBe('Lifetime');
  });
});
