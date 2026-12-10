import React from 'react';
import { Dimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useColors } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import { distUnit } from '../../lib/format';
import { fmtRecapDist } from '../../lib/yearStats';
import { Heading, PAPER, plural, useRise, type PanelProps } from './shared';

const TICK_GAP = 2;

export function ConsistencyPanel({ active, reduceMotion, recap, units }: PanelProps) {
  const c = useColors();
  const { weeks, longestStreak, biggestWeek } = recap;
  const activeWeeks = weeks.filter(Boolean).length;
  const width = Dimensions.get('window').width - 64;
  const tickW = Math.max(1, (width - TICK_GAP * (weeks.length - 1)) / weeks.length);
  const headingStyle = useRise(active, reduceMotion);
  const countStyle = useRise(active, reduceMotion, 140);
  const stripStyle = useRise(active, reduceMotion, 280);
  const statsStyle = useRise(active, reduceMotion, 420);

  return (
    <View style={{ flex: 1, paddingHorizontal: 32, justifyContent: 'center' }}>
      <Animated.View style={headingStyle}>
        <Heading eyebrow="CONSISTENCY" lead="Week in," tail="week out." />
      </Animated.View>

      <Animated.View style={[{ marginTop: 40 }, countStyle]}>
        <Eyebrow style={{ color: PAPER.mid, fontSize: 10 }}>WEEKS WITH A RUN</Eyebrow>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 4 }}>
          <TText variant="monoMedium" style={{ fontSize: 76, lineHeight: 84, letterSpacing: -2.4, color: c.paper }}>
            {activeWeeks}
          </TText>
          <TText variant="mono" style={{ fontSize: 22, color: PAPER.mid, marginLeft: 8, letterSpacing: -0.4 }}>
            of {weeks.length}
          </TText>
        </View>
      </Animated.View>

      <Animated.View style={[{ marginTop: 18, flexDirection: 'row', gap: TICK_GAP, height: 18 }, stripStyle]}>
        {weeks.map((ran, i) => (
          <View key={i} style={{ width: tickW, borderRadius: 1, backgroundColor: ran ? 'rgba(243,237,226,0.8)' : PAPER.faint }} />
        ))}
      </Animated.View>

      <Animated.View style={[{ marginTop: 40, flexDirection: 'row', gap: 32 }, statsStyle]}>
        <View style={{ flex: 1 }}>
          <Eyebrow style={{ color: PAPER.mid, fontSize: 10 }}>LONGEST STREAK</Eyebrow>
          <TText variant="monoMedium" style={{ fontSize: 28, lineHeight: 34, letterSpacing: -0.8, color: c.paper, marginTop: 4 }}>
            {plural(longestStreak, 'day', 'days')}
          </TText>
        </View>
        {biggestWeek ? (
          <View style={{ flex: 1 }}>
            <Eyebrow style={{ color: PAPER.mid, fontSize: 10 }}>BIGGEST WEEK</Eyebrow>
            <TText variant="monoMedium" style={{ fontSize: 28, lineHeight: 34, letterSpacing: -0.8, color: c.paper, marginTop: 4 }}>
              {fmtRecapDist(biggestWeek.km, units)} {distUnit(units)}
            </TText>
            <TText style={{ fontSize: 12, color: PAPER.soft, marginTop: 2 }}>{biggestWeek.label}</TText>
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}
