import { describe, expect, it } from 'vitest';
import { buildTrainingBrief, type BriefKey, type TrainingBriefInput } from '../trainingBrief';

const EMPTY: TrainingBriefInput = { acwr: null, rampPct: null, efficiencyTrendPct: null, easyShare: null, tsb: null };

function row(key: BriefKey, input: Partial<TrainingBriefInput>) {
  const found = buildTrainingBrief({ ...EMPTY, ...input }).find((r) => r.key === key);
  if (!found) throw new Error(`no ${key} row`);
  return found;
}

describe('buildTrainingBrief', () => {
  it('omits every row whose input is null', () => {
    expect(buildTrainingBrief(EMPTY)).toEqual([]);
    expect(buildTrainingBrief({ ...EMPTY, rampPct: 20 })).toEqual([]);
    expect(buildTrainingBrief({ ...EMPTY, tsb: -10 }).map((r) => r.key)).toEqual(['form']);
  });

  it('orders rows load, efficiency, intensity, form', () => {
    const rows = buildTrainingBrief({ acwr: 1, rampPct: 5, efficiencyTrendPct: 2, easyShare: 0.8, tsb: 0 });
    expect(rows.map((r) => r.key)).toEqual(['load', 'efficiency', 'intensity', 'form']);
  });

  it('writes plain text with no exclamation marks', () => {
    const inputs: TrainingBriefInput[] = [
      { acwr: 0.5, rampPct: -40, efficiencyTrendPct: -10, easyShare: 0.4, tsb: -50 },
      { acwr: 1.1, rampPct: 10, efficiencyTrendPct: 0, easyShare: 0.7, tsb: 0 },
      { acwr: 1.4, rampPct: 30, efficiencyTrendPct: 5, easyShare: 0.9, tsb: 20 },
      { acwr: 2, rampPct: null, efficiencyTrendPct: 1, easyShare: 0.76, tsb: 5 },
    ];
    for (const input of inputs) {
      for (const r of buildTrainingBrief(input)) {
        expect(r.text).not.toMatch(/!/);
        expect(r.text).toMatch(/\.$/);
      }
    }
  });
});

describe('load row', () => {
  it('classifies ACWR bands at their boundaries', () => {
    expect(row('load', { acwr: 0.79 }).status).toBe('neutral');
    expect(row('load', { acwr: 0.8 }).status).toBe('good');
    expect(row('load', { acwr: 1.3 }).status).toBe('good');
    expect(row('load', { acwr: 1.31 }).status).toBe('neutral');
    expect(row('load', { acwr: 1.5 }).status).toBe('neutral');
    expect(row('load', { acwr: 1.51 }).status).toBe('watch');
  });

  it('takes its direction words from ACWR, not the km ramp', () => {
    expect(row('load', { acwr: 1.1, rampPct: -12 }).text).toBe('Up on your 4-week average, inside the safe band.');
    expect(row('load', { acwr: 0.9, rampPct: 12 }).text).toBe('Down on your 4-week average, inside the safe band.');
    expect(row('load', { acwr: 1.1, rampPct: null }).text).toBe('Up on your 4-week average, inside the safe band.');
  });

  it('reads an ACWR that displays as 1.00 as level', () => {
    expect(row('load', { acwr: 1.004, rampPct: 30 }).text).toBe('Level with your 4-week average, inside the safe band.');
    expect(row('load', { acwr: 0.996, rampPct: -30 }).text).toBe('Level with your 4-week average, inside the safe band.');
    expect(row('load', { acwr: 1.006 }).text).toBe('Up on your 4-week average, inside the safe band.');
  });

  it('keeps the km ramp as the caption even when it disagrees with ACWR', () => {
    expect(row('load', { acwr: 1.1, rampPct: -12 }).caption).toBe('−12% km vs 4-wk avg');
  });

  it('formats the ACWR value and the signed ramp caption', () => {
    const up = row('load', { acwr: 1.123, rampPct: 12.4 });
    expect(up.value).toBe('1.12');
    expect(up.caption).toBe('+12% km vs 4-wk avg');
    expect(row('load', { acwr: 1, rampPct: -8 }).caption).toBe('−8% km vs 4-wk avg');
  });
});

describe('efficiency row', () => {
  it('needs more than +1% for good and less than −3% for watch', () => {
    expect(row('efficiency', { efficiencyTrendPct: 1.01 }).status).toBe('good');
    expect(row('efficiency', { efficiencyTrendPct: 1 }).status).toBe('neutral');
    expect(row('efficiency', { efficiencyTrendPct: -3 }).status).toBe('neutral');
    expect(row('efficiency', { efficiencyTrendPct: -3.01 }).status).toBe('watch');
  });

  it('reports the change in metres per heartbeat', () => {
    const good = row('efficiency', { efficiencyTrendPct: 2.34 });
    expect(good.value).toBe('+2.3%');
    expect(good.text).toBe('More metres per heartbeat at easy effort.');
    expect(row('efficiency', { efficiencyTrendPct: -4 }).value).toBe('−4.0%');
  });
});

describe('intensity row', () => {
  it('is good from 0.75 and watch below 0.65', () => {
    expect(row('intensity', { easyShare: 0.75 }).status).toBe('good');
    expect(row('intensity', { easyShare: 0.749 }).status).toBe('neutral');
    expect(row('intensity', { easyShare: 0.65 }).status).toBe('neutral');
    expect(row('intensity', { easyShare: 0.649 }).status).toBe('watch');
  });

  it('measures the text against 80/20', () => {
    expect(row('intensity', { easyShare: 0.7 }).text).toBe('Easy share is below 80/20.');
    expect(row('intensity', { easyShare: 0.82 }).text).toBe('Easy share is at or above 80/20.');
    expect(row('intensity', { easyShare: 0.82 }).value).toBe('82%');
  });
});

describe('form row', () => {
  it('reads −30..+5 as building, below as watch, above as fresh', () => {
    expect(row('form', { tsb: -30 }).status).toBe('neutral');
    expect(row('form', { tsb: -30 }).text).toMatch(/^Building\./);
    expect(row('form', { tsb: -30.5 }).status).toBe('watch');
    expect(row('form', { tsb: 5 }).status).toBe('neutral');
    expect(row('form', { tsb: 5.5 }).status).toBe('good');
    expect(row('form', { tsb: 5.5 }).text).toMatch(/^Fresh\./);
  });

  it('signs the value and drops the sign when it rounds to zero', () => {
    expect(row('form', { tsb: -12.4 }).value).toBe('−12');
    expect(row('form', { tsb: 8 }).value).toBe('+8');
    expect(row('form', { tsb: -0.2 }).value).toBe('0');
  });
});
