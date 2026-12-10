import type { Activity } from '../data/models';
import { parseLocalDate } from './week';

type PunchRun = Pick<Activity, 'date' | 'time'>;

/** Start-hour slots; `toHour` is exclusive and a slot may wrap past midnight. */
export const SLOTS = [
  { id: 'early', label: '5a', fromHour: 4, toHour: 7 },
  { id: 'morning', label: '8a', fromHour: 7, toHour: 9 },
  { id: 'lateMorning', label: '10a', fromHour: 9, toHour: 12 },
  { id: 'midday', label: '2p', fromHour: 12, toHour: 17 },
  { id: 'evening', label: '6p', fromHour: 17, toHour: 20 },
  { id: 'night', label: '10p', fromHour: 20, toHour: 4 },
] as const;

export type SlotId = (typeof SLOTS)[number]['id'];

const SLOT_INDEX_BY_HOUR: readonly number[] = (() => {
  const byHour = new Array<number>(24).fill(-1);
  SLOTS.forEach((s, i) => {
    for (let h = s.fromHour; h !== s.toHour; h = (h + 1) % 24) byHour[h] = i;
  });
  return byHour;
})();

/** Slot index for an HH:MM local start time. */
export function slotIndexFor(time: string): number {
  return SLOT_INDEX_BY_HOUR[Number(time.slice(0, 2))];
}

export interface PunchCard {
  /** 7 rows Mon..Sun, each with one count per slot in SLOTS order. */
  grid: number[][];
  peak: { weekday: number; slot: SlotId; count: number } | null;
  total: number;
}

/** Run counts by weekday and start-time slot; peak ties go to the earliest cell. */
export function punchCard(activities: readonly PunchRun[]): PunchCard {
  const grid = Array.from({ length: 7 }, () => new Array<number>(SLOTS.length).fill(0));
  for (const a of activities) {
    const weekday = (parseLocalDate(a.date).getDay() + 6) % 7;
    grid[weekday][slotIndexFor(a.time)] += 1;
  }
  let peak: PunchCard['peak'] = null;
  for (let weekday = 0; weekday < 7; weekday++) {
    for (let slot = 0; slot < SLOTS.length; slot++) {
      const count = grid[weekday][slot];
      if (count > 0 && (!peak || count > peak.count)) peak = { weekday, slot: SLOTS[slot].id, count };
    }
  }
  return { grid, peak, total: activities.length };
}
