import React from 'react';
import { Dimensions, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useColors } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import { distUnit } from '../../lib/format';
import { fmtRecapDist } from '../../lib/yearStats';
import { Heading, PAPER, useEntrance, useRise, type PanelProps } from './shared';

const LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CHART_H = 200;
const GAP = 6;
const STAGGER = 45;
const LABEL_W = 72;

export function MonthsPanel({ active, reduceMotion, recap, units }: PanelProps) {
  const c = useColors();
  const width = Dimensions.get('window').width - 64;
  const barW = (width - GAP * 11) / 12;
  const max = Math.max(...recap.monthlyKm);
  const peakIndex = recap.biggestMonth ? Number(recap.biggestMonth.key.slice(5, 7)) - 1 : -1;
  const headingStyle = useRise(active, reduceMotion);
  const labelStyle = useRise(active, reduceMotion, 12 * STAGGER + 200);
  const captionStyle = useRise(active, reduceMotion, 12 * STAGGER + 320);

  const peakCenter = peakIndex * (barW + GAP) + barW / 2;
  const labelLeft = Math.min(Math.max(peakCenter - LABEL_W / 2, 0), width - LABEL_W);
  const peakH = peakIndex >= 0 && max > 0 ? (recap.monthlyKm[peakIndex] / max) * CHART_H : 0;

  return (
    <View style={{ flex: 1, paddingHorizontal: 32, justifyContent: 'center' }}>
      <Animated.View style={headingStyle}>
        <Heading eyebrow="THE MONTHS" lead="The year," tail="month by month." />
      </Animated.View>

      <View style={{ marginTop: 56, width, height: CHART_H }}>
        {peakIndex >= 0 ? (
          <Animated.View
            style={[{ position: 'absolute', left: labelLeft, width: LABEL_W, bottom: peakH + 8, alignItems: 'center' }, labelStyle]}
          >
            <TText variant="monoMedium" style={{ fontSize: 13, color: c.paper, letterSpacing: -0.2 }}>
              {fmtRecapDist(recap.monthlyKm[peakIndex], units)} {distUnit(units)}
            </TText>
          </Animated.View>
        ) : null}
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: CHART_H, flexDirection: 'row', alignItems: 'flex-end', gap: GAP }}>
          {recap.monthlyKm.map((km, i) => (
            <MonthBar
              key={i}
              index={i}
              height={max > 0 ? (km / max) * CHART_H : 0}
              width={barW}
              color={i === peakIndex ? c.accent : 'rgba(243,237,226,0.32)'}
              active={active}
              reduceMotion={reduceMotion}
            />
          ))}
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: GAP, marginTop: 10, width }}>
        {LETTERS.map((l, i) => (
          <TText
            key={i}
            variant="mono"
            style={{ width: barW, textAlign: 'center', fontSize: 10, color: i === peakIndex ? c.paper : PAPER.soft }}
          >
            {l}
          </TText>
        ))}
      </View>

      {peakIndex >= 0 ? (
        <Animated.View style={[{ marginTop: 28 }, captionStyle]}>
          <Eyebrow style={{ color: PAPER.mid, fontSize: 10 }}>BIGGEST MONTH</Eyebrow>
          <TText variant="serifItalic" style={{ fontSize: 26, lineHeight: 30, color: c.paper, marginTop: 4 }}>
            {NAMES[peakIndex]}.
          </TText>
        </Animated.View>
      ) : null}
    </View>
  );
}

function MonthBar({ index, height, width, color, active, reduceMotion }: {
  index: number;
  height: number;
  width: number;
  color: string;
  active: boolean;
  reduceMotion: boolean;
}) {
  const t = useEntrance(active, reduceMotion, index * STAGGER, 620);
  // A month with any km keeps a sliver so it reads as run, not missing.
  const target = height > 0 ? Math.max(height, 2) : 0;
  const style = useAnimatedStyle(() => ({ height: target * t.value }));
  return (
    <View style={{ width, height: CHART_H, justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', bottom: 0, width, height: 1, backgroundColor: PAPER.faint }} />
      <Animated.View style={[{ width, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: color }, style]} />
    </View>
  );
}
