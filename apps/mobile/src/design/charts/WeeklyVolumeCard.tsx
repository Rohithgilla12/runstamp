import React from 'react';
import { View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { WeekVolume } from '../../analytics/volume';
import { distUnit, fmtDistShort } from '../../lib/format';
import { useAppState } from '../../state/AppState';
import { FONT } from '../fonts';
import { ShareableChartCard } from '../ShareableChartCard';
import { useColors } from '../theme';
import { TText } from '../typography';
import { ChartTile } from './ChartTile';

interface Props {
  weeks: readonly WeekVolume[];
  /** 4-week rolling mean of km, aligned with `weeks`. */
  ramp: readonly number[];
  rampNowPct: number | null;
  longRunShare: number | null;
  biggestKm: number | null;
  periodLabel: string;
}

const W = 300;
const H = 112;
const TOP = 14;
const BOTTOM = 16;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const EXPLANATION =
  'Each bar is one Monday-to-Sunday week. The shaded base is that week’s longest run. ' +
  'The dashed line is the 4-week average. Ramp now compares the last full week with the four before it.';

function signedPct(n: number): string {
  const r = Math.round(n);
  if (r === 0) return '0%';
  return `${r > 0 ? '+' : '−'}${Math.abs(r)}%`;
}

function weekStartLabel(w: WeekVolume): string {
  const d = w.weekKey.start;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function WeeklyVolumeCard({ weeks, ramp, rampNowPct, longRunShare, biggestKm, periodLabel }: Props) {
  const c = useColors();
  const { units } = useAppState();
  if (weeks.length === 0) return null;

  const max = Math.max(1, ...weeks.map((w) => w.km), ...ramp);
  const innerH = H - TOP - BOTTOM;
  const base = TOP + innerH;
  const slot = W / weeks.length;
  const gap = Math.min(4, slot * 0.25);
  const barW = Math.max(1, slot - gap);
  const y = (km: number) => base - (km / max) * innerH;
  const rampPath = ramp.map((v, i) => `${i === 0 ? 'M' : 'L'}${(i * slot + slot / 2).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const unit = distUnit(units);

  return (
    <ShareableChartCard
      title="Weekly volume"
      subtitle={`${periodLabel} · bars ${unit} · shaded long run · dashed 4-wk avg`}
      explanation={EXPLANATION}
    >
      <Svg width={W} height={H}>
        <SvgText x={0} y={9} fontSize={8} fill={c.ink3} fontFamily={FONT.mono}>{`${fmtDistShort(max, units)} ${unit}`}</SvgText>
        <Line x1={0} x2={W} y1={base} y2={base} stroke={c.line} strokeWidth={1} />
        {weeks.map((w, i) => {
          const x = i * slot + gap / 2;
          return (
            <React.Fragment key={w.weekKey.start.getTime()}>
              <Rect x={x} y={y(w.km)} width={barW} height={base - y(w.km)} rx={barW > 4 ? 1.5 : 0} fill={c.ink} opacity={0.85} />
              <Rect x={x} y={y(w.longRunKm)} width={barW} height={base - y(w.longRunKm)} fill={c.paper3} opacity={0.9} />
            </React.Fragment>
          );
        })}
        <Path d={rampPath} stroke={c.ink3} strokeWidth={1.4} strokeDasharray="3 2" fill="none" />
        <SvgText x={0} y={H - 3} fontSize={8} fill={c.ink3} fontFamily={FONT.mono}>{weekStartLabel(weeks[0])}</SvgText>
        <SvgText x={W} y={H - 3} fontSize={8} fill={c.ink3} textAnchor="end" fontFamily={FONT.mono}>{weekStartLabel(weeks[weeks.length - 1])}</SvgText>
      </Svg>
      <View style={{ flexDirection: 'row', gap: 14, marginTop: 8 }}>
        <ChartTile label="RAMP NOW" value={rampNowPct === null ? '—' : signedPct(rampNowPct)} />
        <ChartTile label="LONG-RUN SHARE" value={longRunShare === null ? '—' : `${Math.round(longRunShare * 100)}%`} />
        <ChartTile label="BIGGEST WK" value={biggestKm === null ? '—' : `${fmtDistShort(biggestKm, units)} ${unit}`} />
      </View>
      <TText style={{ fontSize: 10.5, lineHeight: 14, color: c.ink3, marginTop: 8 }}>
        Ramp uses the last full week against the four before it, so a week still in progress doesn’t read as a drop.
      </TText>
    </ShareableChartCard>
  );
}
