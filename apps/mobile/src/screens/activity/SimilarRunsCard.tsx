import React, { useCallback, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import type { Activity } from '../../data/models';
import { similarRuns } from '../../analytics/runDebrief';
import { FONT } from '../../design/fonts';
import { useColors, type Units } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import { DebriefCard } from './DebriefCard';

const H = 60;
const AXIS_Y = 28;
const PAD_X = 10;

export function SimilarRunsCard({ run, activities, units }: { run: Activity; activities: Activity[]; units: Units }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width), []);
  const sim = useMemo(() => similarRuns(run, activities), [run, activities]);
  if (!sim) return null;

  const all = [...sim.peerPaces, sim.thisPace];
  const slow = Math.max(...all);
  const fast = Math.min(...all);
  const span = Math.max(1, slow - fast);
  // Slower runs sit left, faster right, so "better" reads to the right like the rank.
  const x = (pace: number) => PAD_X + ((slow - pace) / span) * (width - PAD_X * 2);
  const anchor = (px: number) => (px < PAD_X + 20 ? 'start' : px > width - PAD_X - 20 ? 'end' : 'middle');

  const toUnit = (km: number) => (units === 'mi' ? km / 1.609 : km);
  const band = `${Math.round(toUnit(sim.minKm))}–${Math.round(toUnit(sim.maxKm))} ${units === 'mi' ? 'mi' : 'km'}`;
  const eff = sim.efficiency;

  return (
    <DebriefCard title={`Against your ${band} runs`} subtitle={`${sim.of} runs · each dot is one run`}>
      <View onLayout={onLayout} style={{ marginTop: 6, height: H }}>
        {width > 0 && (
          <Svg width={width} height={H}>
            <Line x1={PAD_X} x2={width - PAD_X} y1={AXIS_Y} y2={AXIS_Y} stroke={c.line} />
            {sim.peerPaces.map((p, i) => (
              <Circle key={i} cx={x(p)} cy={AXIS_Y + ((i % 3) - 1) * 6} r={3.6} fill={c.ink3} opacity={0.55} />
            ))}
            <Line x1={x(sim.medianPace)} x2={x(sim.medianPace)} y1={AXIS_Y - 14} y2={AXIS_Y + 14} stroke={c.ink2} strokeDasharray="2 2" />
            <SvgText x={x(sim.medianPace)} y={AXIS_Y + 23} fontSize={8} textAnchor={anchor(x(sim.medianPace))} fill={c.ink3} fontFamily={FONT.mono}>median</SvgText>
            <Circle cx={x(sim.thisPace)} cy={AXIS_Y} r={5.5} fill={c.ink} stroke={c.paper} strokeWidth={1.5} />
            <SvgText x={x(sim.thisPace)} y={AXIS_Y - 11} fontSize={8.5} textAnchor={anchor(x(sim.thisPace))} fill={c.ink} fontFamily={FONT.monoMedium}>this run</SvgText>
            <SvgText x={PAD_X} y={H - 1} fontSize={8} fill={c.ink3} fontFamily={FONT.mono}>slower</SvgText>
            <SvgText x={width - PAD_X} y={H - 1} fontSize={8} textAnchor="end" fill={c.ink3} fontFamily={FONT.mono}>faster</SvgText>
          </Svg>
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: 14, marginTop: 6 }}>
        <Figure label="RANK" value={ordinal(sim.rank)} unit={`of ${sim.of}`} />
        {eff && <Figure label="EFFICIENCY" value={eff.metresPerBeat.toFixed(2)} unit="m/beat" />}
        {eff && eff.deltaPct !== null && (
          <Figure
            label="VS MEDIAN"
            value={`${eff.deltaPct > 0 ? '+' : eff.deltaPct < 0 ? '−' : ''}${Math.abs(eff.deltaPct).toFixed(1)}%`}
            color={eff.deltaPct > 0 ? c.moss : c.ink}
          />
        )}
      </View>
    </DebriefCard>
  );
}

function Figure({ label, value, unit, color }: { label: string; value: string; unit?: string; color?: string }) {
  const c = useColors();
  return (
    <View>
      <Eyebrow style={{ fontSize: 9.5, letterSpacing: 1.3, color: c.ink3 }}>{label}</Eyebrow>
      <TText variant="monoMedium" style={{ fontSize: 14, color: color ?? c.ink }}>
        {value}
        {unit ? <TText variant="mono" style={{ fontSize: 10, color: c.ink3 }}>{` ${unit}`}</TText> : null}
      </TText>
    </View>
  );
}

function ordinal(n: number): string {
  const teen = n % 100;
  if (teen >= 11 && teen <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}
