import { describe, expect, it } from 'vitest';
import { zoneBounds } from '../hrZones';
import {
  climbPerKm,
  driftVerdict,
  halvesFromLegs,
  halvesFromSpeed,
  metresPerBeat,
  pacingHalves,
  similarRuns,
  splitLegs,
  splitSummary,
  splitsFromStreams,
  zoneMinutes,
  type RunLike,
} from '../runDebrief';

// zoneBounds(190, 60): Z1 125-138, Z2 138-151, Z3 151-164, Z4 164-177, Z5 177-190.
const ZONES = zoneBounds(190, 60);

const legsOf = (secs: number[], distanceKm: number) =>
  splitLegs(secs.map((sec, i) => ({ k: i + 1, sec, hr: 150 })), distanceKm);

describe('zoneMinutes', () => {
  it('puts a sample on a boundary in the higher zone', () => {
    const out = zoneMinutes([137, 138, 150, 151], 240, ZONES);
    expect(out?.map((z) => z.minutes)).toEqual([1, 2, 1, 0, 0]);
  });

  it('clamps samples below Z1 into Z1 and above max into Z5', () => {
    const out = zoneMinutes([90, 200], 120, ZONES);
    expect(out?.[0].minutes).toBe(1);
    expect(out?.[4].minutes).toBe(1);
  });

  it('drops HR dropouts from both the minutes and the percentage base', () => {
    const out = zoneMinutes([0, 0, 140, 140], 240, ZONES);
    expect(out?.[1].minutes).toBe(2);
    expect(out?.[1].pct).toBe(100);
    expect(out?.reduce((s, z) => s + z.minutes, 0)).toBe(2);
  });

  it('returns null for a run with no HR', () => {
    expect(zoneMinutes([], 3600, ZONES)).toBeNull();
    expect(zoneMinutes([0, 0, 0], 3600, ZONES)).toBeNull();
  });
});

describe('splitLegs', () => {
  it('reads a partial final split as a pace over its real length', () => {
    const legs = legsOf([300, 300, 300, 120], 3.4);
    expect(legs[3].km).toBeCloseTo(0.4, 6);
    expect(legs[3].secPerKm).toBeCloseTo(300, 6);
  });

  it('treats every split as a whole km when the count does not cover a partial tail', () => {
    const legs = legsOf([300, 300, 300], 3.4);
    expect(legs.map((l) => l.km)).toEqual([1, 1, 1]);
  });
});

describe('pacing halves', () => {
  it('reports a faster second half as a negative split with a negative delta', () => {
    const h = halvesFromLegs(legsOf([300, 300, 290, 290], 4));
    expect(h?.deltaSecPerKm).toBe(-10);
    expect(h?.verdict).toBe('negative');
    expect(h?.firstSecPerKm).toBe(300);
    expect(h?.secondSecPerKm).toBe(290);
  });

  it('reports a slower second half as a positive split', () => {
    const h = halvesFromLegs(legsOf([290, 290, 300, 300], 4));
    expect(h?.deltaSecPerKm).toBe(10);
    expect(h?.verdict).toBe('positive');
  });

  it('calls a delta within 3 s even, and just past it not even', () => {
    expect(halvesFromLegs(legsOf([300, 303], 2))?.verdict).toBe('even');
    expect(halvesFromLegs(legsOf([303, 300], 2))?.verdict).toBe('even');
    expect(halvesFromLegs(legsOf([300, 304], 2))?.verdict).toBe('positive');
  });

  it('shares the middle split of an odd count between the halves', () => {
    const h = halvesFromLegs(legsOf([300, 310, 320], 3));
    expect(h?.firstSecPerKm).toBeCloseTo((300 + 155) / 1.5, 6);
    expect(h?.secondSecPerKm).toBeCloseTo((155 + 320) / 1.5, 6);
  });

  it('does not mistake a short final split for a fast finish', () => {
    expect(halvesFromLegs(legsOf([300, 300, 300, 120], 3.4))?.verdict).toBe('even');
  });

  it('splits a speed stream at the distance midpoint and ignores stopped samples', () => {
    const speed = [4, 4, 0, 4, 4, 4, 5, 5, 0, 0, 5, 5];
    const h = halvesFromSpeed(speed);
    expect(h?.firstSecPerKm).toBeCloseTo(250, 6);
    expect(h?.secondSecPerKm).toBeCloseTo(200, 6);
    expect(h?.verdict).toBe('negative');
  });

  it('falls back to the speed stream when there are no splits', () => {
    expect(pacingHalves([], [4, 4, 4, 4, 4, 5, 5, 5, 5])?.verdict).toBe('negative');
    expect(pacingHalves([], null)).toBeNull();
  });
});

describe('splitSummary', () => {
  it('ignores a partial final split for the fastest split and the spread', () => {
    const s = splitSummary(legsOf([300, 310, 50], 2.2));
    expect(s?.fastestIndex).toBe(0);
    expect(s?.spreadSec).toBeCloseTo(5, 6);
  });
});

describe('driftVerdict', () => {
  it('bands at 5% and 10%', () => {
    expect(driftVerdict(4.99)).toBe('steady');
    expect(driftVerdict(-2)).toBe('steady');
    expect(driftVerdict(5)).toBe('some');
    expect(driftVerdict(10)).toBe('some');
    expect(driftVerdict(10.01)).toBe('significant');
  });
});

describe('climbPerKm', () => {
  // Trapezoid sum of this speed stream is 42 units against a 4.2 km run, so km = units / 10.
  // Cumulative km per sample: 0 .2 .4 .6 .8 1.2 1.8 2.4 3.0 3.6 4.2
  const speed = [2, 2, 2, 2, 2, 6, 6, 6, 6, 6, 6];

  it('places climbs by normalised distance, not by elapsed time or raw stream units', () => {
    const altitude = [0, 0, 0, 0, 0, 0, 5, 5, 5, 12, 8];
    expect(climbPerKm(altitude, speed, 4.2, 5)).toEqual([0, 5, 0, 7, 0]);
  });

  it('rescales when the run distance disagrees with the integrated speed', () => {
    const altitude = [0, 0, 0, 0, 0, 0, 5, 5, 5, 12, 8];
    // Same stream, run recorded as 6.3 km: climbs land 1.5x further along, at 2.25 and 4.95 km.
    expect(climbPerKm(altitude, speed, 6.3, 7)).toEqual([0, 0, 5, 0, 7, 0, 0]);
  });

  it('returns null without a speed stream', () => {
    expect(climbPerKm([0, 10], [], 5, 5)).toBeNull();
  });
});

describe('similarRuns', () => {
  const run = (id: string, distance: number, pace: number, avgHr = 150): RunLike => ({
    id, distance, pace, seconds: distance * pace, avgHr,
  });
  const me = run('me', 10, 300);

  it('excludes the run itself from its peers and from the minimum count', () => {
    const peers = [run('a', 9, 310), run('b', 11, 290), run('c', 10, 305), run('d', 12, 320)];
    expect(similarRuns(me, [me, ...peers])).toBeNull();

    const out = similarRuns(me, [me, ...peers, run('e', 8, 280)]);
    expect(out?.of).toBe(6);
    expect(out?.peerPaces).toHaveLength(5);
    expect(out?.rank).toBe(3);
    expect(out?.medianPace).toBe(305);
  });

  it('keeps runs inside ±25% of the distance and drops ones outside', () => {
    const peers = [run('a', 7.4, 1), run('b', 12.6, 1), run('c', 7.5, 310), run('d', 12.5, 310),
      run('e', 10, 310), run('f', 10, 310), run('g', 10, 310)];
    const out = similarRuns(me, [me, ...peers]);
    expect(out?.of).toBe(6);
    expect(out?.rank).toBe(1);
  });

  it('computes metres per beat and the delta against the peer median', () => {
    expect(metresPerBeat({ distance: 10, seconds: 3000, avgHr: 150 })).toBeCloseTo(10000 / 50 / 150, 9);
    const peers = ['a', 'b', 'c', 'd', 'e'].map((id) => run(id, 10, 300, 160));
    const out = similarRuns(me, peers);
    const expectedDelta = (160 / 150 - 1) * 100;
    expect(out?.efficiency?.deltaPct).toBeCloseTo(expectedDelta, 6);
  });

  it('omits efficiency when this run has no HR but still ranks it', () => {
    const noHr = run('me', 10, 300, 0);
    const peers = ['a', 'b', 'c', 'd', 'e'].map((id) => run(id, 10, 310));
    const out = similarRuns(noHr, peers);
    expect(out?.rank).toBe(1);
    expect(out?.efficiency).toBeNull();
  });
});

describe('split lengths from the source', () => {
  it('uses a reported tail length instead of reading it as a whole km', () => {
    const splits = [
      ...Array.from({ length: 10 }, (_, i) => ({ k: i + 1, sec: 300, hr: 150, km: 1 })),
      { k: 11, sec: 1, hr: 150, km: 0.004 },
    ];
    const legs = splitLegs(splits, 10);
    expect(legs).toHaveLength(10);
    expect(legs.every((l) => l.secPerKm === 300)).toBe(true);
    expect(halvesFromLegs(legs)?.verdict).toBe('even');
  });

  it('keeps a real partial tail and reads it as a pace', () => {
    const legs = splitLegs([{ k: 1, sec: 300, hr: 0, km: 1 }, { k: 2, sec: 120, hr: 0, km: 0.4 }], 1.4);
    expect(legs[1].secPerKm).toBe(300);
  });
});

describe('splitsFromStreams', () => {
  it('rebuilds even km splits from a constant speed', () => {
    const speed = Array.from({ length: 301 }, () => 1000 / 300);
    const out = splitsFromStreams(speed, null, 1500, 5);
    expect(out?.map((s) => s.sec)).toEqual([300, 300, 300, 300, 300]);
    expect(out?.every((s) => s.km === 1)).toBe(true);
  });

  it('ends with a partial km carrying its real length', () => {
    const speed = Array.from({ length: 101 }, () => 1000 / 300);
    const out = splitsFromStreams(speed, null, 750, 2.5);
    expect(out).toHaveLength(3);
    expect(out?.[2].km).toBeCloseTo(0.5, 6);
    expect(out?.[2].sec).toBe(150);
  });

  it('averages HR within each km', () => {
    const speed = Array.from({ length: 101 }, () => 1000 / 300);
    const hr = Array.from({ length: 100 }, (_, i) => (i < 50 ? 140 : 160));
    const out = splitsFromStreams(speed, hr, 600, 2);
    expect(out?.map((s) => s.hr)).toEqual([140, 160]);
  });
});
