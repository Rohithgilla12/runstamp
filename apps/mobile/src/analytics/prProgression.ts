/** PR distances the backend tracks, with the short labels the chips use. */
export const PR_DISTANCES = [
  { distanceM: 1000, label: '1K' },
  { distanceM: 1609, label: 'Mile' },
  { distanceM: 5000, label: '5K' },
  { distanceM: 10000, label: '10K' },
  { distanceM: 21097, label: 'Half' },
  { distanceM: 42195, label: 'Full' },
] as const;

export interface DatedEffort {
  distanceM: number;
  timeSeconds: number;
  /** RFC 3339 timestamp. */
  achievedAt: string;
  activityId: string;
  city: string;
  country: string;
}

export interface CityRecord {
  city: string;
  country: string;
  timeSeconds: number;
  achievedAt: string;
  activityId: string;
  /** Runs in this city that covered the distance. */
  efforts: number;
}

const byTime = (a: DatedEffort, b: DatedEffort) => Date.parse(a.achievedAt) - Date.parse(b.achievedAt);

/** Efforts at one distance, oldest first. */
export function effortsAt<T extends DatedEffort>(efforts: readonly T[], distanceM: number): T[] {
  return efforts.filter((e) => e.distanceM === distanceM).sort(byTime);
}

/** PR distances that have at least one effort, in PR_DISTANCES order. */
export function availableDistances(efforts: readonly DatedEffort[]): number[] {
  const present = new Set(efforts.map((e) => e.distanceM));
  return PR_DISTANCES.filter((d) => present.has(d.distanceM)).map((d) => d.distanceM);
}

/** The efforts that set a new best at a distance, oldest first; a tie is not a PR. */
export function runningBest<T extends DatedEffort>(efforts: readonly T[], distanceM: number): T[] {
  const out: T[] = [];
  let best = Infinity;
  for (const e of effortsAt(efforts, distanceM)) {
    if (e.timeSeconds < best) {
      best = e.timeSeconds;
      out.push(e);
    }
  }
  return out;
}

/** Best effort per city at a distance, fastest first; efforts without a city are left out. */
export function cityRecords(efforts: readonly DatedEffort[], distanceM: number): CityRecord[] {
  const byCity = new Map<string, CityRecord>();
  for (const e of effortsAt(efforts, distanceM)) {
    if (!e.city) continue;
    const key = `${e.city}\u0000${e.country}`;
    const rec = byCity.get(key);
    if (!rec) {
      byCity.set(key, { city: e.city, country: e.country, timeSeconds: e.timeSeconds, achievedAt: e.achievedAt, activityId: e.activityId, efforts: 1 });
      continue;
    }
    rec.efforts += 1;
    if (e.timeSeconds < rec.timeSeconds) {
      rec.timeSeconds = e.timeSeconds;
      rec.achievedAt = e.achievedAt;
      rec.activityId = e.activityId;
    }
  }
  return [...byCity.values()].sort((a, b) => a.timeSeconds - b.timeSeconds || Date.parse(a.achievedAt) - Date.parse(b.achievedAt));
}

/** Three-letter postmark code from a city name, e.g. "Hyderabad" to "HYD". */
export function cityCode(city: string): string {
  // Strips punctuation, digits and spaces rather than using \p{L}, which older Hermes builds reject.
  return city.replace(/[\s\d.,'’()\-/]/g, '').slice(0, 3).toUpperCase();
}
