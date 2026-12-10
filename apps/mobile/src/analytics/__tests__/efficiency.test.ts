import { describe, expect, it } from 'vitest';
import { dayOffset, efficiencySeries, efficiencyTrend, efficiencyTrendPct, metresPerBeat } from '../efficiency';

// hrMax 190 / resting 60: Z2 tops out at 151 bpm, so < 151 is easy.
const HR_MAX = 190;
const HR_REST = 60;

function run(date: string, avgHr: number, time = '07:00', distance = 10, seconds = 3000) {
  return { date, time, distance, seconds, avgHr };
}

describe('metresPerBeat', () => {
  it('divides metres per minute by beats per minute', () => {
    // 10 km in 50 min = 200 m/min; at 150 bpm that is 1.333 m per beat.
    expect(metresPerBeat({ distance: 10, seconds: 3000, avgHr: 150 })).toBeCloseTo(200 / 150);
  });

  it('returns null without HR, duration, or distance', () => {
    expect(metresPerBeat({ distance: 10, seconds: 3000, avgHr: 0 })).toBeNull();
    expect(metresPerBeat({ distance: 10, seconds: 0, avgHr: 150 })).toBeNull();
    expect(metresPerBeat({ distance: 0, seconds: 3000, avgHr: 150 })).toBeNull();
  });
});

describe('efficiencySeries', () => {
  it('keeps only Z1–2 runs with HR, oldest first', () => {
    const out = efficiencySeries(
      [
        run('2026-05-20', 140),
        run('2026-05-18', 155), // Z3, dropped
        run('2026-05-10', 0), // no HR, dropped
        run('2026-05-12', 130),
      ],
      HR_MAX,
      HR_REST,
    );
    expect(out.map((p) => p.date)).toEqual(['2026-05-12', '2026-05-20']);
    expect(out[0].value).toBeCloseTo(200 / 130);
  });

  it('drops a run sitting exactly on the Z2/Z3 boundary', () => {
    expect(efficiencySeries([run('2026-05-12', 151)], HR_MAX, HR_REST)).toEqual([]);
    expect(efficiencySeries([run('2026-05-12', 150)], HR_MAX, HR_REST)).toHaveLength(1);
  });

  it('orders same-day runs by start time', () => {
    const out = efficiencySeries(
      [run('2026-05-12', 140, '18:00'), run('2026-05-12', 120, '06:00')],
      HR_MAX,
      HR_REST,
    );
    expect(out.map((p) => p.value)).toEqual([200 / 120, 200 / 140]);
  });
});

describe('efficiencyTrendPct', () => {
  // Day offsets from 2026-05-31: 0, -14, -28, -35, -42, -60.
  const now = new Date(2026, 4, 31, 18, 0);
  const line = (slopePerDay: number) => (x: number) => 1 + slopePerDay * (x + 42);
  const points = (f: (x: number) => number) => [
    { date: '2026-04-26', value: f(-35) },
    { date: '2026-05-03', value: f(-28) },
    { date: '2026-05-17', value: f(-14) },
    { date: '2026-05-31', value: f(0) },
  ];

  it('reports the fitted change over the span relative to the fitted start', () => {
    // Fitted start (day -42) is 1.0; +0.001/day over 42 days is +4.2%.
    expect(efficiencyTrendPct(points(line(0.001)), 6, now)).toBeCloseTo(4.2);
  });

  it('is negative for a declining trend', () => {
    expect(efficiencyTrendPct(points(line(-0.001)), 6, now)).toBeCloseTo(-4.2);
  });

  it('ignores points on or before the window start', () => {
    const withOld = [
      { date: '2026-04-01', value: 50 },
      { date: '2026-04-19', value: 50 },
      ...points(line(0.001)),
    ];
    expect(efficiencyTrendPct(withOld, 6, now)).toBeCloseTo(4.2);
  });

  it('returns null with fewer than 4 points in the window', () => {
    expect(efficiencyTrendPct(points(line(0.001)).slice(1), 6, now)).toBeNull();
  });

  it('returns null when every point shares one day', () => {
    const sameDay = [1, 1.1, 1.2, 1.3].map((value) => ({ date: '2026-05-30', value }));
    expect(efficiencyTrendPct(sameDay, 6, now)).toBeNull();
  });
});

describe('efficiencyTrend', () => {
  const now = new Date(2026, 4, 31, 18, 0);
  const pts = [
    { date: '2026-04-26', value: 1.007 },
    { date: '2026-05-03', value: 1.014 },
    { date: '2026-05-17', value: 1.028 },
    { date: '2026-05-31', value: 1.042 },
  ];

  it('returns the fitted line ends behind the reported percent', () => {
    const t = efficiencyTrend(pts, 6, now);
    expect(t?.fromDay).toBe(-42);
    expect(t?.start).toBeCloseTo(1.0);
    expect(t?.end).toBeCloseTo(1.042);
    expect(t?.pct).toBeCloseTo(efficiencyTrendPct(pts, 6, now) ?? NaN);
  });

  it('is null whenever efficiencyTrendPct is null', () => {
    expect(efficiencyTrend(pts.slice(1), 6, now)).toBeNull();
  });
});

describe('dayOffset', () => {
  it('counts calendar days back from today', () => {
    const now = new Date(2026, 4, 31, 23, 30);
    expect(dayOffset('2026-05-31', now)).toBe(0);
    expect(dayOffset('2026-05-01', now)).toBe(-30);
  });
});
