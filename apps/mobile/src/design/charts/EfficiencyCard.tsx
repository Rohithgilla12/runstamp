import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { dayOffset, type EfficiencyPoint, type EfficiencyTrend } from '../../analytics/efficiency';
import { FONT } from '../fonts';
import { ShareableChartCard } from '../ShareableChartCard';
import { useColors } from '../theme';
import { TText } from '../typography';
import { ChartTile } from './ChartTile';

interface Props {
  series: readonly EfficiencyPoint[];
  trend: EfficiencyTrend | null;
  now: Date;
}

const W = 300;
const H = 92;
const TOP = 14;
const BOTTOM = 16;
const SIDE = 6;
const WINDOW_DAYS = 84;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const EXPLANATION =
  'Metres covered per heartbeat on runs whose average heart rate sits in Z1–2. Rising means more speed for ' +
  'the same cardiac cost. The line is a least-squares fit over the last 6 weeks, the same fit the training brief reports.';

export function EfficiencyCard({ series, trend, now }: Props) {
  const c = useColors();
  const points = series
    .map((p) => ({ x: dayOffset(p.date, now), value: p.value }))
    .filter((p) => p.x > -WINDOW_DAYS && p.x <= 0);
  if (points.length === 0) return null;

  const values = points.map((p) => p.value).concat(trend ? [trend.start, trend.end] : []);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max(0.02, (hi - lo) * 0.15);
  const yMin = lo - pad;
  const yMax = hi + pad;
  const base = H - BOTTOM;
  const x = (day: number) => SIDE + ((day + WINDOW_DAYS) / WINDOW_DAYS) * (W - SIDE * 2);
  const y = (v: number) => base - ((v - yMin) / (yMax - yMin)) * (base - TOP);
  const rising = trend !== null && trend.pct > 0;
  const trendColor = rising ? c.moss : c.ink2;
  const startMonth = MONTHS[new Date(now.getFullYear(), now.getMonth(), now.getDate() - WINDOW_DAYS).getMonth()];
  const latest = points[points.length - 1].value;

  return (
    <ShareableChartCard
      title="Aerobic efficiency"
      subtitle="Easy runs · metres per heartbeat · 12 weeks"
      explanation={EXPLANATION}
    >
      <Svg width={W} height={H}>
        <Line x1={0} x2={W} y1={base} y2={base} stroke={c.line} strokeWidth={1} />
        {points.map((p, i) => (
          <Circle key={i} cx={x(p.x)} cy={y(p.value)} r={2.4} fill={c.ink3} opacity={0.6} />
        ))}
        {trend && (
          <>
            <Line x1={x(trend.fromDay)} y1={y(trend.start)} x2={x(0)} y2={y(trend.end)} stroke={trendColor} strokeWidth={1.8} strokeLinecap="round" />
            <SvgText x={W} y={Math.max(9, y(trend.end) - 6)} fontSize={9} fill={trendColor} textAnchor="end" fontFamily={FONT.monoMedium}>
              {trend.end.toFixed(2)}
            </SvgText>
          </>
        )}
        <SvgText x={0} y={H - 3} fontSize={8} fill={c.ink3} fontFamily={FONT.mono}>{startMonth}</SvgText>
        <SvgText x={W} y={H - 3} fontSize={8} fill={c.ink3} textAnchor="end" fontFamily={FONT.mono}>now</SvgText>
      </Svg>
      <View style={{ flexDirection: 'row', gap: 14, marginTop: 8 }}>
        <ChartTile label="6-WK TREND" value={trend ? `${trend.pct > 0 ? '+' : trend.pct < 0 ? '−' : ''}${Math.abs(trend.pct).toFixed(1)}%` : '—'} />
        <ChartTile label="LATEST" value={latest.toFixed(2)} unit="m/beat" />
        <ChartTile label="EASY RUNS" value={String(points.length)} />
      </View>
      {!trend && (
        <TText style={{ fontSize: 10.5, color: c.ink3, marginTop: 8 }}>The trend line needs four easy runs with heart rate in the last 6 weeks.</TText>
      )}
    </ShareableChartCard>
  );
}
