const THRESHOLDS = {
  acwr: { safeLow: 0.8, safeHigh: 1.3, watchAbove: 1.5 },
  efficiencyPct: { goodAbove: 1, watchBelow: -3 },
  easyShare: { goodFrom: 0.75, watchBelow: 0.65, target: 0.8 },
  tsb: { watchBelow: -30, freshAbove: 5 },
} as const;

export type BriefKey = 'load' | 'efficiency' | 'intensity' | 'form';
export type BriefStatus = 'good' | 'neutral' | 'watch';

export interface BriefRow {
  key: BriefKey;
  label: string;
  value: string;
  caption: string;
  status: BriefStatus;
  text: string;
}

export interface TrainingBriefInput {
  acwr: number | null;
  rampPct: number | null;
  efficiencyTrendPct: number | null;
  easyShare: number | null;
  tsb: number | null;
}

/** Signed number with a typographic minus; zero after rounding carries no sign. */
function signed(n: number, digits: number): string {
  const abs = Math.abs(n).toFixed(digits);
  if (Number(abs) === 0) return abs;
  return (n > 0 ? '+' : '−') + abs;
}

function loadRow(acwr: number, rampPct: number | null): BriefRow {
  const t = THRESHOLDS.acwr;
  let status: BriefStatus;
  let text: string;
  if (acwr < t.safeLow) {
    status = 'neutral';
    text = 'Well down on your 4-week average, below the safe band.';
  } else if (acwr <= t.safeHigh) {
    status = 'good';
    // Direction follows ACWR, the number the status comes from, so the words cannot contradict the dot.
    const hundredths = Math.round(acwr * 100);
    text =
      hundredths === 100 ? 'Level with your 4-week average, inside the safe band.'
      : hundredths > 100 ? 'Up on your 4-week average, inside the safe band.'
      : 'Down on your 4-week average, inside the safe band.';
  } else if (acwr <= t.watchAbove) {
    status = 'neutral';
    text = 'Up on your 4-week average, above the safe band.';
  } else {
    status = 'watch';
    text = 'Well up on your 4-week average, past the safe band.';
  }
  return {
    key: 'load',
    label: 'Load',
    value: acwr.toFixed(2),
    caption: rampPct === null ? 'Acute vs chronic load' : `${signed(rampPct, 0)}% km vs 4-wk avg`,
    status,
    text,
  };
}

function efficiencyRow(pct: number): BriefRow {
  const t = THRESHOLDS.efficiencyPct;
  const status: BriefStatus = pct > t.goodAbove ? 'good' : pct < t.watchBelow ? 'watch' : 'neutral';
  const text = {
    good: 'More metres per heartbeat at easy effort.',
    neutral: 'Metres per heartbeat at easy effort are holding.',
    watch: 'Fewer metres per heartbeat at easy effort.',
  }[status];
  return { key: 'efficiency', label: 'Efficiency', value: `${signed(pct, 1)}%`, caption: 'Metres per beat, easy runs', status, text };
}

function intensityRow(share: number): BriefRow {
  const t = THRESHOLDS.easyShare;
  const status: BriefStatus = share >= t.goodFrom ? 'good' : share < t.watchBelow ? 'watch' : 'neutral';
  const text =
    share >= t.target ? 'Easy share is at or above 80/20.'
    : status === 'good' ? 'Easy share is close to 80/20.'
    : status === 'neutral' ? 'Easy share is below 80/20.'
    : 'Easy share is well below 80/20.';
  return { key: 'intensity', label: 'Intensity', value: `${Math.round(share * 100)}%`, caption: 'Easy share, last 4 wk', status, text };
}

function formRow(tsb: number): BriefRow {
  const t = THRESHOLDS.tsb;
  const status: BriefStatus = tsb < t.watchBelow ? 'watch' : tsb > t.freshAbove ? 'good' : 'neutral';
  const text = {
    good: 'Fresh. Fitness is ahead of recent fatigue.',
    neutral: 'Building. Form sits in the usual training range.',
    watch: 'Fatigue is well ahead of fitness.',
  }[status];
  return { key: 'form', label: 'Form', value: signed(tsb, 0), caption: 'Fitness minus fatigue', status, text };
}

/** One row per available metric, in load, efficiency, intensity, form order. */
export function buildTrainingBrief(input: TrainingBriefInput): BriefRow[] {
  const rows: BriefRow[] = [];
  if (input.acwr !== null) rows.push(loadRow(input.acwr, input.rampPct));
  if (input.efficiencyTrendPct !== null) rows.push(efficiencyRow(input.efficiencyTrendPct));
  if (input.easyShare !== null) rows.push(intensityRow(input.easyShare));
  if (input.tsb !== null) rows.push(formRow(input.tsb));
  return rows;
}
