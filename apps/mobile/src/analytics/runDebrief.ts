import type { Zone } from './hrZones';

/** km is the split's real length when the source knows it. */
export interface SplitInput { k: number; sec: number; hr: number; km?: number }

/** One split with its real length, so a partial final km reads as a pace, not a time. */
export interface SplitLeg { k: number; km: number; sec: number; secPerKm: number; hr: number }

export interface ZoneTime extends Zone { minutes: number; pct: number }

export type PacingVerdict = 'negative' | 'even' | 'positive';

export interface Halves {
  firstSecPerKm: number;
  secondSecPerKm: number;
  /** Second half minus first half. Negative means the second half was faster. */
  deltaSecPerKm: number;
  verdict: PacingVerdict;
}

export interface SplitSummary {
  avgSecPerKm: number;
  /** Population standard deviation of whole-km split paces, or null with fewer than 2. */
  spreadSec: number | null;
  /** Index into the legs of the fastest whole-km split, or -1. */
  fastestIndex: number;
}

export type DriftVerdict = 'steady' | 'some' | 'significant';

export interface RunLike { id: string; distance: number; seconds: number; pace: number; avgHr: number }

export interface Efficiency {
  metresPerBeat: number;
  medianMetresPerBeat: number | null;
  /** This run against the peers' median, in percent. Null when no peer has HR. */
  deltaPct: number | null;
}

export interface SimilarRuns {
  minKm: number;
  maxKm: number;
  peerPaces: number[];
  thisPace: number;
  rank: number;
  of: number;
  medianPace: number;
  efficiency: Efficiency | null;
}

export const EVEN_SPLIT_TOLERANCE_SEC = 3;
export const SIMILAR_DISTANCE_TOLERANCE = 0.25;
export const MIN_SIMILAR_PEERS = 5;
const WHOLE_KM_MIN = 0.5;
const STOPPED_MPS = 0.5;

const MIN_LEG_KM = 0.02;

export function splitLegs(splits: readonly SplitInput[], distanceKm: number): SplitLeg[] {
  const usable = splits.filter((s) => s.sec > 0);
  const n = usable.length;
  const tail = distanceKm - (n - 1);
  const inferredLastKm = n > 0 && Math.ceil(distanceKm - 1e-6) === n && tail > 0 && tail < 1 ? tail : 1;
  return usable
    .map((s, i) => {
      const km = s.km ?? (i === n - 1 ? inferredLastKm : 1);
      return { k: s.k, km, sec: s.sec, secPerKm: s.sec / km, hr: s.hr };
    })
    // A few metres of trailing split would otherwise read as an absurd pace.
    .filter((l) => l.km >= MIN_LEG_KM);
}

/** Per-km splits rebuilt from evenly spaced speed and HR samples, for sources that send no splits. */
export function splitsFromStreams(
  speed: readonly number[],
  heartrate: readonly number[] | null,
  durationSec: number,
  distanceKm: number,
): SplitInput[] | null {
  const cum = cumulativeKm(speed, distanceKm);
  if (!cum || durationSec <= 0) return null;
  const dt = durationSec / (cum.length - 1);
  const timeAtKm = (target: number): number => {
    let i = 1;
    while (i < cum.length && cum[i] < target) i++;
    if (i >= cum.length) return durationSec;
    const span = cum[i] - cum[i - 1];
    const frac = span > 0 ? (target - cum[i - 1]) / span : 0;
    return (i - 1 + frac) * dt;
  };
  const hrBetween = (t0: number, t1: number): number => {
    if (!heartrate || heartrate.length === 0) return 0;
    const step = durationSec / heartrate.length;
    let sum = 0;
    let count = 0;
    for (let j = Math.floor(t0 / step); j < Math.min(heartrate.length, Math.ceil(t1 / step)); j++) {
      if (heartrate[j] > 0) { sum += heartrate[j]; count += 1; }
    }
    return count > 0 ? Math.round(sum / count) : 0;
  };
  const out: SplitInput[] = [];
  let prevT = 0;
  for (let k = 1; k - 1 < distanceKm - 1e-6; k++) {
    const end = Math.min(k, distanceKm);
    const t = timeAtKm(end);
    out.push({ k, sec: Math.round(t - prevT), hr: hrBetween(prevT, t), km: end - (k - 1) });
    prevT = t;
  }
  return out.length > 0 ? out : null;
}

/** Minutes and share per zone. A sample on a boundary belongs to the higher zone, matching classifyAvgHr. */
export function zoneMinutes(hr: readonly number[], durationSec: number, zones: readonly Zone[]): ZoneTime[] | null {
  if (hr.length === 0 || durationSec <= 0 || zones.length === 0) return null;
  const secPerSample = durationSec / hr.length;
  const counts = zones.map(() => 0);
  let valid = 0;
  for (const bpm of hr) {
    if (!(bpm > 0)) continue;
    counts[zoneIndex(bpm, zones)] += 1;
    valid += 1;
  }
  if (valid === 0) return null;
  return zones.map((z, i) => ({ ...z, minutes: (counts[i] * secPerSample) / 60, pct: (counts[i] / valid) * 100 }));
}

function zoneIndex(bpm: number, zones: readonly Zone[]): number {
  for (let i = 0; i < zones.length - 1; i++) {
    if (bpm < zones[i].high) return i;
  }
  return zones.length - 1;
}

function toHalves(first: number, second: number): Halves {
  const delta = second - first;
  const verdict: PacingVerdict =
    delta < -EVEN_SPLIT_TOLERANCE_SEC ? 'negative' : delta > EVEN_SPLIT_TOLERANCE_SEC ? 'positive' : 'even';
  return { firstSecPerKm: first, secondSecPerKm: second, deltaSecPerKm: delta, verdict };
}

/** Halves by distance; the split straddling the midpoint is shared pro rata. */
export function halvesFromLegs(legs: readonly SplitLeg[]): Halves | null {
  if (legs.length < 2) return null;
  const totalKm = legs.reduce((s, l) => s + l.km, 0);
  const totalSec = legs.reduce((s, l) => s + l.sec, 0);
  const half = totalKm / 2;
  let covered = 0;
  let firstSec = 0;
  for (const leg of legs) {
    if (covered >= half) break;
    const take = Math.min(leg.km, half - covered);
    firstSec += leg.secPerKm * take;
    covered += take;
  }
  return toHalves(firstSec / half, (totalSec - firstSec) / half);
}

/** Halves from an evenly time-spaced speed stream (m/s). Stopped samples are dropped from both time and distance. */
export function halvesFromSpeed(speed: readonly number[]): Halves | null {
  const moving = speed.filter((v) => v >= STOPPED_MPS);
  if (moving.length < 4) return null;
  // With a constant sample interval, distance is proportional to speed and time to sample count.
  const total = moving.reduce((s, v) => s + v, 0);
  const half = total / 2;
  let covered = 0;
  let firstSamples = 0;
  for (const v of moving) {
    if (covered >= half) break;
    const take = Math.min(v, half - covered);
    firstSamples += take / v;
    covered += take;
  }
  return toHalves((firstSamples / half) * 1000, ((moving.length - firstSamples) / half) * 1000);
}

export function pacingHalves(legs: readonly SplitLeg[], speed: readonly number[] | null): Halves | null {
  return halvesFromLegs(legs) ?? (speed ? halvesFromSpeed(speed) : null);
}

export function splitSummary(legs: readonly SplitLeg[]): SplitSummary | null {
  if (legs.length === 0) return null;
  const totalKm = legs.reduce((s, l) => s + l.km, 0);
  const totalSec = legs.reduce((s, l) => s + l.sec, 0);
  let fastestIndex = -1;
  const whole: number[] = [];
  legs.forEach((l, i) => {
    if (l.km < WHOLE_KM_MIN) return;
    whole.push(l.secPerKm);
    if (fastestIndex === -1 || l.secPerKm < legs[fastestIndex].secPerKm) fastestIndex = i;
  });
  let spreadSec: number | null = null;
  if (whole.length >= 2) {
    const mean = whole.reduce((s, v) => s + v, 0) / whole.length;
    spreadSec = Math.sqrt(whole.reduce((s, v) => s + (v - mean) ** 2, 0) / whole.length);
  }
  return { avgSecPerKm: totalSec / totalKm, spreadSec, fastestIndex };
}

export function driftVerdict(pct: number): DriftVerdict {
  if (pct < 5) return 'steady';
  if (pct <= 10) return 'some';
  return 'significant';
}

/** Cumulative km at each speed sample, scaled so the last sample equals the run's recorded distance. */
export function cumulativeKm(speed: readonly number[], distanceKm: number): number[] | null {
  if (speed.length < 2 || distanceKm <= 0) return null;
  const cum = [0];
  for (let i = 1; i < speed.length; i++) {
    const v = (Math.max(0, speed[i - 1]) + Math.max(0, speed[i])) / 2;
    cum.push(cum[i - 1] + v);
  }
  const total = cum[cum.length - 1];
  if (total <= 0) return null;
  const scale = distanceKm / total;
  return cum.map((d) => d * scale);
}

/** Positive altitude change per km, with altitude samples placed on the distance axis through the speed stream. */
export function climbPerKm(
  altitude: readonly number[],
  speed: readonly number[],
  distanceKm: number,
  kmCount: number,
): number[] | null {
  if (altitude.length < 2 || kmCount < 1) return null;
  const cum = cumulativeKm(speed, distanceKm);
  if (!cum) return null;
  const out = new Array<number>(kmCount).fill(0);
  const lastAlt = altitude.length - 1;
  const lastSpeed = cum.length - 1;
  for (let j = 1; j < altitude.length; j++) {
    const gain = altitude[j] - altitude[j - 1];
    if (!(gain > 0)) continue;
    const pos = ((j - 0.5) / lastAlt) * lastSpeed;
    const i = Math.min(lastSpeed - 1, Math.floor(pos));
    const km = cum[i] + (cum[i + 1] - cum[i]) * (pos - i);
    out[Math.min(kmCount - 1, Math.floor(km))] += gain;
  }
  return out;
}

export function metresPerBeat(run: Pick<RunLike, 'distance' | 'seconds' | 'avgHr'>): number | null {
  if (!(run.avgHr > 0) || !(run.seconds > 0) || !(run.distance > 0)) return null;
  return (run.distance * 1000) / (run.seconds / 60) / run.avgHr;
}

function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function similarRuns(run: RunLike, all: readonly RunLike[]): SimilarRuns | null {
  if (!(run.distance > 0) || !(run.pace > 0)) return null;
  const minKm = run.distance * (1 - SIMILAR_DISTANCE_TOLERANCE);
  const maxKm = run.distance * (1 + SIMILAR_DISTANCE_TOLERANCE);
  const peers = all.filter((a) => a.id !== run.id && a.pace > 0 && a.distance >= minKm && a.distance <= maxKm);
  if (peers.length < MIN_SIMILAR_PEERS) return null;

  const peerPaces = peers.map((p) => p.pace);
  const rank = 1 + peerPaces.filter((p) => p < run.pace).length;

  let efficiency: Efficiency | null = null;
  const mpb = metresPerBeat(run);
  if (mpb !== null) {
    const peerMpb = peers.map(metresPerBeat).filter((v): v is number => v !== null);
    const medianMpb = peerMpb.length > 0 ? median(peerMpb) : null;
    efficiency = {
      metresPerBeat: mpb,
      medianMetresPerBeat: medianMpb,
      deltaPct: medianMpb ? ((mpb - medianMpb) / medianMpb) * 100 : null,
    };
  }

  return {
    minKm,
    maxKm,
    peerPaces,
    thisPace: run.pace,
    rank,
    of: peers.length + 1,
    medianPace: median(peerPaces),
    efficiency,
  };
}
