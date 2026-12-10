import React from 'react';
import { Dimensions, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useColors } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import { SLOTS } from '../../analytics/punchcard';
import { clearPeak, peakPhrase } from '../../lib/yearStats';
import { Heading, PAPER, plural, useEntrance, useRise, type PanelProps } from './shared';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const ROW_H = 32;
const DAY_COL = 22;
const MAX_DOT = 22;
const STAGGER = 14;

export function RhythmPanel({ active, reduceMotion, recap }: PanelProps) {
  const c = useColors();
  const { grid } = recap.punch;
  const peak = clearPeak(recap.punch);
  const max = Math.max(...grid.flat());
  const cellW = (Dimensions.get('window').width - 64 - DAY_COL) / SLOTS.length;
  const headingStyle = useRise(active, reduceMotion);
  const lineStyle = useRise(active, reduceMotion, 7 * SLOTS.length * STAGGER + 120);

  return (
    <View style={{ flex: 1, paddingHorizontal: 32, justifyContent: 'center' }}>
      <Animated.View style={headingStyle}>
        <Heading eyebrow="RHYTHM" lead="When you" tail="run." />
      </Animated.View>

      <View style={{ marginTop: 36 }}>
        <View style={{ flexDirection: 'row', marginLeft: DAY_COL, marginBottom: 6 }}>
          {SLOTS.map((s) => (
            <TText key={s.id} variant="mono" style={{ width: cellW, textAlign: 'center', fontSize: 10, color: PAPER.soft }}>
              {s.label}
            </TText>
          ))}
        </View>
        {grid.map((row, weekday) => (
          <View key={weekday} style={{ flexDirection: 'row', alignItems: 'center', height: ROW_H }}>
            <TText variant="mono" style={{ width: DAY_COL, fontSize: 10, color: PAPER.soft }}>{DAYS[weekday]}</TText>
            {row.map((count, slot) => {
              const isPeak = peak !== null && peak.weekday === weekday && peak.slot === SLOTS[slot].id;
              return (
                <View key={slot} style={{ width: cellW, alignItems: 'center', justifyContent: 'center' }}>
                  {count > 0 ? (
                    <PunchDot
                      size={Math.max(6, MAX_DOT * Math.sqrt(count / max))}
                      color={isPeak ? c.accent : 'rgba(243,237,226,0.78)'}
                      delay={(weekday * SLOTS.length + slot) * STAGGER}
                      active={active}
                      reduceMotion={reduceMotion}
                    />
                  ) : (
                    <View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: PAPER.faint }} />
                  )}
                </View>
              );
            })}
          </View>
        ))}
      </View>

      {peak ? (
        <Animated.View style={[{ marginTop: 32 }, lineStyle]}>
          <Eyebrow style={{ color: PAPER.mid, fontSize: 10 }}>YOUR HOUR</Eyebrow>
          <TText variant="serifItalic" style={{ fontSize: 26, lineHeight: 30, color: c.paper, marginTop: 4 }}>
            {peakPhrase(peak)}
          </TText>
          <TText variant="mono" style={{ fontSize: 13, color: PAPER.strong, marginTop: 6 }}>
            {plural(peak.count, 'run', 'runs')}.
          </TText>
        </Animated.View>
      ) : null}
    </View>
  );
}

function PunchDot({ size, color, delay, active, reduceMotion }: {
  size: number;
  color: string;
  delay: number;
  active: boolean;
  reduceMotion: boolean;
}) {
  const t = useEntrance(active, reduceMotion, delay, 360);
  const style = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ scale: 0.4 + 0.6 * t.value }] }));
  return <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }, style]} />;
}
