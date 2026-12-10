import React from 'react';
import { View } from 'react-native';
import { computeDecoupling } from '../../analytics/decoupling';
import { driftVerdict, type DriftVerdict, type Halves, type PacingVerdict, type SplitLeg } from '../../analytics/runDebrief';
import { Card } from '../../design/atoms';
import { useColors, type Units } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import { fmtPace } from '../../lib/format';

const PACING_LABEL: Record<PacingVerdict, string> = {
  negative: 'Negative split',
  even: 'Even split',
  positive: 'Positive split',
};

const DRIFT_COPY: Record<DriftVerdict, string> = {
  steady: 'Steady. Under 5% reads as aerobically sound.',
  some: 'Some drift. Pace per beat fell 5–10% in the second half.',
  significant: 'Significant drift. Pace per beat fell over 10% in the second half.',
};

const DECOUPLING_MIN_SPLITS = 6;

export function PacingDriftRow({ halves, legs, units }: { halves: Halves | null; legs: SplitLeg[]; units: Units }) {
  const wholeWithHr = legs.filter((l) => l.km === 1 && l.hr > 0);
  const drift = computeDecoupling(legs.filter((l) => l.km === 1));

  const perMile = units === 'mi';
  const delta = halves ? Math.round(halves.deltaSecPerKm * (perMile ? 1.609 : 1)) : null;

  let driftCopy: string;
  if (drift !== null) driftCopy = DRIFT_COPY[driftVerdict(drift)];
  else if (legs.length === 0) driftCopy = 'No splits for this run.';
  else if (wholeWithHr.length === 0) driftCopy = 'No HR in the splits.';
  else if (wholeWithHr.length < DECOUPLING_MIN_SPLITS) driftCopy = `Too short to read. Needs ${DECOUPLING_MIN_SPLITS} km of splits with HR.`;
  else driftCopy = 'Not a steady run.';

  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Block
        label="PACING"
        value={delta === null ? '—' : `${delta < 0 ? '−' : delta > 0 ? '+' : ''}${Math.abs(delta)}`}
        unit={delta === null ? undefined : perMile ? ' s/mi' : ' s/km'}
        verdict={
          halves
            ? `${PACING_LABEL[halves.verdict]}. 2nd half ${fmtPace(halves.secondSecPerKm, units)} vs ${fmtPace(halves.firstSecPerKm, units)}.`
            : 'Not enough splits or pace data.'
        }
      />
      <Block
        label="CARDIAC DRIFT"
        value={drift === null ? '—' : `${drift < 0 ? '−' : ''}${Math.abs(drift).toFixed(1)}`}
        unit={drift === null ? undefined : '%'}
        verdict={driftCopy}
      />
    </View>
  );
}

function Block({ label, value, unit, verdict }: { label: string; value: string; unit?: string; verdict: string }) {
  const c = useColors();
  return (
    <Card style={{ flex: 1, backgroundColor: c.paper2, paddingHorizontal: 12, paddingVertical: 11 }}>
      <Eyebrow style={{ fontSize: 9.5, letterSpacing: 1.3, color: c.ink3 }}>{label}</Eyebrow>
      <TText variant="monoMedium" style={{ fontSize: 22, letterSpacing: -0.8, lineHeight: 26, color: c.ink, marginTop: 6 }}>
        {value}
        {unit ? <TText variant="monoMedium" style={{ fontSize: 12, letterSpacing: 0, color: c.ink }}>{unit}</TText> : null}
      </TText>
      <TText style={{ fontSize: 10.5, lineHeight: 14, color: c.ink2, marginTop: 3 }}>{verdict}</TText>
    </Card>
  );
}
