import React from 'react';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import type { DatedEffort } from '../../analytics/prProgression';
import { fmtTime } from '../../lib/format';
import { FONT } from '../fonts';
import { ShareableChartCard } from '../ShareableChartCard';
import { useColors } from '../theme';
import { TText } from '../typography';

interface Props {
  label: string;
  /** Every effort at the distance, oldest first. */
  efforts: readonly DatedEffort[];
  /** The efforts that set a new best, oldest first. */
  prs: readonly DatedEffort[];
  now: Date;
}

const W = 300;
const H = 112;
const TOP = 14;
const BOTTOM = 16;
const SIDE = 6;

export function PrProgressionCard({ label, efforts, prs, now }: Props) {
  const c = useColors();
  if (efforts.length === 0 || prs.length === 0) return null;

  const times = efforts.map((e) => e.timeSeconds);
  const slowest = Math.max(...times);
  const best = prs[prs.length - 1];
  const pad = Math.max(5, (slowest - best.timeSeconds) * 0.08);
  const t0 = Date.parse(efforts[0].achievedAt);
  const t1 = Math.max(now.getTime(), Date.parse(efforts[efforts.length - 1].achievedAt), t0 + 1);
  const base = H - BOTTOM;
  const x = (iso: string) => SIDE + ((Date.parse(iso) - t0) / (t1 - t0)) * (W - SIDE * 2);
  // Inverted axis: a faster time plots higher.
  const y = (sec: number) => base - ((slowest + pad - sec) / (slowest + pad - (best.timeSeconds - pad))) * (base - TOP);

  let step = `M${x(prs[0].achievedAt).toFixed(1)} ${y(prs[0].timeSeconds).toFixed(1)}`;
  for (let i = 1; i < prs.length; i++) {
    const px = x(prs[i].achievedAt).toFixed(1);
    step += ` L${px} ${y(prs[i - 1].timeSeconds).toFixed(1)} L${px} ${y(prs[i].timeSeconds).toFixed(1)}`;
  }
  step += ` L${(W - SIDE).toFixed(1)} ${y(best.timeSeconds).toFixed(1)}`;
  const firstYear = new Date(t0).getFullYear();

  return (
    <ShareableChartCard
      title={`${label}, over time`}
      subtitle={`Best ${label} inside any run · solar dots are new PRs`}
      explanation="Every run that covered the distance is a faint dot at its fastest split for it. The line is your best so far; it only steps down when you set a PR."
    >
      <TText variant="monoMedium" style={{ fontSize: 22, letterSpacing: -0.6, color: c.accent, marginBottom: 2 }}>{fmtTime(best.timeSeconds)}</TText>
      <Svg width={W} height={H}>
        <Line x1={0} x2={W} y1={base} y2={base} stroke={c.line} strokeWidth={1} />
        {efforts.map((e) => (
          <Circle key={e.activityId} cx={x(e.achievedAt)} cy={y(e.timeSeconds)} r={2.6} fill={c.ink3} opacity={0.5} />
        ))}
        <Path d={step} stroke={c.ink} strokeWidth={1.6} fill="none" />
        {prs.map((e) => (
          <Circle key={e.activityId} cx={x(e.achievedAt)} cy={y(e.timeSeconds)} r={3.6} fill={c.accent} stroke={c.paper2} strokeWidth={1.2} />
        ))}
        <SvgText x={2} y={9} fontSize={8} fill={c.ink3} fontFamily={FONT.mono}>{fmtTime(best.timeSeconds)}</SvgText>
        <SvgText x={2} y={base - 4} fontSize={8} fill={c.ink3} fontFamily={FONT.mono}>{fmtTime(slowest)}</SvgText>
        <SvgText x={0} y={H - 3} fontSize={8} fill={c.ink3} fontFamily={FONT.mono}>{firstYear}</SvgText>
        <SvgText x={W} y={H - 3} fontSize={8} fill={c.ink3} textAnchor="end" fontFamily={FONT.mono}>now</SvgText>
      </Svg>
      <TText style={{ fontSize: 11, color: c.ink2, marginTop: 6 }}>
        <TText variant="mono" style={{ fontSize: 11, color: c.ink2 }}>{prs.length}</TText> {prs.length === 1 ? 'PR' : 'PRs'} across{' '}
        <TText variant="mono" style={{ fontSize: 11, color: c.ink2 }}>{efforts.length}</TText> {efforts.length === 1 ? 'run' : 'runs'} since{' '}
        <TText variant="mono" style={{ fontSize: 11, color: c.ink2 }}>{firstYear}</TText>.
      </TText>
    </ShareableChartCard>
  );
}
