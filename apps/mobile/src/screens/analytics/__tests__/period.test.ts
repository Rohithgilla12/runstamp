import { describe, expect, it } from 'vitest';
import { initialVolumePeriod, isCurrentPeriod, labelVolumePeriod, volumeReducer, type VolumePeriod } from '../period';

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

describe('labelVolumePeriod', () => {
  it('labels each scope', () => {
    expect(labelVolumePeriod(at({ scope: 'year' }))).toBe('2026');
    expect(labelVolumePeriod(at({ scope: 'month' }))).toBe('Dec 2026');
    expect(labelVolumePeriod(at({ scope: 'all' }))).toBe('Lifetime');
  });
});
