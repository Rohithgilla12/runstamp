import React from 'react';
import { View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { INTENSITY_METHOD_NOTE, type WeekIntensity } from '../../analytics/intensity';
import { FONT } from '../fonts';
import { ShareableChartCard } from '../ShareableChartCard';
import { useColors } from '../theme';
import { LegendChip, LegendRow } from './ChartLegend';

interface Props {
  weeks: readonly WeekIntensity[];
}

const W = 300;
const H = 108;
const TOP = 6;
const BOTTOM = 16;
const LABEL_W = 28;
const TARGET = 0.8;

export function IntensityCard({ weeks }: Props) {
  const c = useColors();
  if (!weeks.some((w) => w.seconds > 0)) return null;

  const plotW = W - LABEL_W;
  const innerH = H - TOP - BOTTOM;
  const base = TOP + innerH;
  const slot = plotW / weeks.length;
  const barW = Math.max(2, slot - 14);
  const targetY = base - TARGET * innerH;

  return (
    <ShareableChartCard
      title="Intensity by week"
      subtitle="Time in Z1–2 / Z3 / Z4–5 · line at 80% easy"
      explanation={INTENSITY_METHOD_NOTE}
    >
      <Svg width={W} height={H}>
        {weeks.map((w, i) => {
          const x = i * slot + (slot - barW) / 2;
          const label = i === weeks.length - 1 ? 'now' : `W${w.weekKey.isoWeek}`;
          const easyH = w.easy * innerH;
          const modH = w.moderate * innerH;
          const hardH = w.hard * innerH;
          return (
            <React.Fragment key={w.weekKey.start.getTime()}>
              {w.seconds > 0 ? (
                <>
                  <Rect x={x} y={base - easyH} width={barW} height={easyH} fill={c.ink} />
                  <Rect x={x} y={base - easyH - modH} width={barW} height={modH} fill={c.ink3} />
                  <Rect x={x} y={base - easyH - modH - hardH} width={barW} height={hardH} fill={c.paper3} stroke={c.ink3} strokeWidth={0.6} />
                </>
              ) : (
                <Line x1={x} x2={x + barW} y1={base} y2={base} stroke={c.ink3} strokeWidth={1} opacity={0.5} />
              )}
              <SvgText x={x + barW / 2} y={H - 4} fontSize={8} fill={c.ink3} textAnchor="middle" fontFamily={FONT.mono}>{label}</SvgText>
            </React.Fragment>
          );
        })}
        <Line x1={0} x2={plotW} y1={targetY} y2={targetY} stroke={c.paper} strokeWidth={1.6} strokeDasharray="4 3" />
        <SvgText x={W} y={targetY + 3} fontSize={8.5} fill={c.ink2} textAnchor="end" fontFamily={FONT.mono}>80%</SvgText>
      </Svg>
      <View style={{ marginTop: 8 }}>
        <LegendRow>
          <LegendChip color={c.ink} label="Easy" />
          <LegendChip color={c.ink3} label="Moderate" />
          <LegendChip color={c.ink3} label="Hard" outline />
        </LegendRow>
      </View>
    </ShareableChartCard>
  );
}
