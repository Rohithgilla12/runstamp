import React from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useColors } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import { distUnit } from '../../lib/format';
import { GROUND, Heading, PAPER, fmtDayMonth, toUnits, useRise, type PanelProps } from './shared';

interface Row {
  label: string;
  unit: string;
  current: number;
  previous: number;
}

export function VsLastYearPanel({ active, reduceMotion, recap, units }: PanelProps) {
  const headingStyle = useRise(active, reduceMotion);
  const yoy = recap.vsLastYear;
  if (!yoy) return null;
  const prevYear = recap.year - 1;
  // Whole numbers on both sides, so the delta is the difference the reader sees.
  const rows: Row[] = [
    { label: distUnit(units).toUpperCase(), unit: distUnit(units), current: Math.round(toUnits(yoy.current.km, units)), previous: Math.round(toUnits(yoy.previous.km, units)) },
    { label: 'RUNS', unit: '', current: yoy.current.runs, previous: yoy.previous.runs },
    { label: 'HOURS', unit: 'h', current: Math.round(yoy.current.seconds / 3600), previous: Math.round(yoy.previous.seconds / 3600) },
  ];
  const through = yoy.through ? fmtDayMonth(new Date(recap.year, Number(yoy.through.slice(0, 2)) - 1, Number(yoy.through.slice(3)))) : null;

  return (
    <View style={{ flex: 1, paddingHorizontal: 32, justifyContent: 'center' }}>
      <Animated.View style={headingStyle}>
        <Heading eyebrow="YEAR ON YEAR" lead={`${recap.year} against`} tail={`${prevYear}.`} />
        {through ? (
          <TText style={{ fontSize: 12, color: PAPER.mid, marginTop: 10 }}>Both years, 1 Jan to {through}.</TText>
        ) : null}
      </Animated.View>

      <View style={{ marginTop: 36, gap: 28 }}>
        {rows.map((row, i) => (
          <DeltaRow key={row.label} row={row} prevYear={prevYear} delay={140 + i * 120} active={active} reduceMotion={reduceMotion} />
        ))}
      </View>
    </View>
  );
}

function DeltaRow({ row, prevYear, delay, active, reduceMotion }: {
  row: Row;
  prevYear: number;
  delay: number;
  active: boolean;
  reduceMotion: boolean;
}) {
  const c = useColors();
  const style = useRise(active, reduceMotion, delay);
  const delta = row.current - row.previous;
  const suffix = row.unit ? ` ${row.unit}` : '';
  const deltaText = delta === 0 ? 'level' : `${delta > 0 ? '+' : '−'}${Math.abs(delta).toLocaleString()}${suffix}`;
  const deltaColor = delta > 0 ? GROUND.moss : delta < 0 ? GROUND.ink3 : PAPER.mid;

  return (
    <Animated.View style={style}>
      <Eyebrow style={{ color: PAPER.mid, fontSize: 10 }}>{row.label}</Eyebrow>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 4 }}>
        <TText variant="monoMedium" style={{ fontSize: 48, lineHeight: 54, letterSpacing: -1.4, color: c.paper }}>
          {row.current.toLocaleString()}
        </TText>
        <TText variant="monoMedium" style={{ fontSize: 16, color: deltaColor, marginLeft: 12, letterSpacing: -0.2 }}>
          {deltaText}
        </TText>
      </View>
      <TText variant="mono" style={{ fontSize: 11, color: PAPER.soft, marginTop: 2 }}>
        {row.previous.toLocaleString()}{suffix} in {prevYear}
      </TText>
    </Animated.View>
  );
}
