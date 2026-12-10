import { describe, expect, it } from 'vitest';
import { punchCard, slotIndexFor, SLOTS } from '../punchcard';

const slotOf = (time: string) => SLOTS[slotIndexFor(time)].id;

describe('SLOTS', () => {
  it('assigns every hour of the day to exactly one slot', () => {
    const counts = SLOTS.map(() => 0);
    for (let h = 0; h < 24; h++) counts[slotIndexFor(`${String(h).padStart(2, '0')}:00`)] += 1;
    expect(counts).toEqual([3, 2, 3, 5, 3, 8]);
  });
});

describe('slotIndexFor', () => {
  it('starts each slot on its fromHour and ends before toHour', () => {
    expect(slotOf('03:59')).toBe('night');
    expect(slotOf('04:00')).toBe('early');
    expect(slotOf('06:59')).toBe('early');
    expect(slotOf('07:00')).toBe('morning');
    expect(slotOf('08:59')).toBe('morning');
    expect(slotOf('09:00')).toBe('lateMorning');
    expect(slotOf('11:59')).toBe('lateMorning');
    expect(slotOf('12:00')).toBe('midday');
    expect(slotOf('16:59')).toBe('midday');
    expect(slotOf('17:00')).toBe('evening');
    expect(slotOf('19:59')).toBe('evening');
    expect(slotOf('20:00')).toBe('night');
    expect(slotOf('00:00')).toBe('night');
  });
});

describe('punchCard', () => {
  it('places runs by weekday (Mon first) and start slot', () => {
    // 2026-05-11 is a Monday, 2026-05-17 a Sunday.
    const card = punchCard([
      { date: '2026-05-11', time: '06:15' },
      { date: '2026-05-17', time: '21:30' },
      { date: '2026-05-17', time: '02:00' },
    ]);
    expect(card.grid).toHaveLength(7);
    expect(card.grid[0]).toEqual([1, 0, 0, 0, 0, 0]);
    expect(card.grid[6]).toEqual([0, 0, 0, 0, 0, 2]);
    expect(card.grid.slice(1, 6).flat().every((n) => n === 0)).toBe(true);
    expect(card.total).toBe(3);
  });

  it('keeps a post-midnight run on its own calendar day', () => {
    // A 01:00 Tuesday run is Tuesday night, not Monday.
    const card = punchCard([{ date: '2026-05-12', time: '01:00' }]);
    expect(card.grid[1][5]).toBe(1);
    expect(card.grid[0][5]).toBe(0);
  });

  it('reports the busiest cell as the peak', () => {
    const card = punchCard([
      { date: '2026-05-13', time: '18:00' },
      { date: '2026-05-20', time: '19:30' },
      { date: '2026-05-16', time: '07:30' },
    ]);
    expect(card.peak).toEqual({ weekday: 2, slot: 'evening', count: 2 });
  });

  it('breaks peak ties toward the earliest weekday, then slot', () => {
    const card = punchCard([
      { date: '2026-05-16', time: '07:30' },
      { date: '2026-05-12', time: '18:00' },
      { date: '2026-05-12', time: '05:00' },
    ]);
    expect(card.peak).toEqual({ weekday: 1, slot: 'early', count: 1 });
  });

  it('has no peak when empty', () => {
    const card = punchCard([]);
    expect(card.peak).toBeNull();
    expect(card.total).toBe(0);
    expect(card.grid.flat().every((n) => n === 0)).toBe(true);
  });
});
