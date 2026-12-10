import React from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useColors } from '../../design/theme';
import { TText } from '../../design/typography';
import { fmtTime } from '../../lib/format';
import type { BestEffort } from '../../services/bestEfforts';
import { Heading, PAPER, fmtDayMonth, useRise, type PanelProps } from './shared';

const SHOWN = 6;

export function RecordsPanel({ active, reduceMotion, recap }: PanelProps) {
  const shown = recap.records.slice(0, SHOWN);
  const more = recap.records.length - shown.length;
  const headingStyle = useRise(active, reduceMotion);
  const moreStyle = useRise(active, reduceMotion, 140 + SHOWN * 70);

  return (
    <View style={{ flex: 1, paddingHorizontal: 32, justifyContent: 'center' }}>
      <Animated.View style={headingStyle}>
        <Heading eyebrow="RECORDS" lead={`Set in ${recap.year}.`} tail="Still standing." />
      </Animated.View>

      <View style={{ marginTop: 32 }}>
        {shown.map((effort, i) => (
          <RecordRow key={effort.distanceM} effort={effort} index={i} active={active} reduceMotion={reduceMotion} />
        ))}
        <View style={{ height: 1, backgroundColor: PAPER.hairline }} />
      </View>

      {more > 0 ? (
        <Animated.View style={moreStyle}>
          <TText style={{ fontSize: 12, color: PAPER.mid, marginTop: 18 }}>+ {more} more.</TText>
        </Animated.View>
      ) : null}
    </View>
  );
}

function RecordRow({ effort, index, active, reduceMotion }: {
  effort: BestEffort;
  index: number;
  active: boolean;
  reduceMotion: boolean;
}) {
  const c = useColors();
  const style = useRise(active, reduceMotion, 140 + index * 70);
  return (
    <Animated.View
      style={[{ flexDirection: 'row', alignItems: 'baseline', paddingVertical: 12, borderTopWidth: 1, borderTopColor: PAPER.hairline }, style]}
    >
      <TText variant="monoMedium" style={{ width: 84, fontSize: 12, letterSpacing: 1.2, color: PAPER.strong }}>
        {effort.label.toUpperCase()}
      </TText>
      <TText variant="monoMedium" style={{ flex: 1, fontSize: 30, lineHeight: 36, letterSpacing: -1, color: c.paper }}>
        {fmtTime(effort.timeSeconds)}
      </TText>
      <TText variant="mono" style={{ fontSize: 11, color: PAPER.soft }}>{fmtDayMonth(new Date(effort.achievedAt))}</TText>
    </Animated.View>
  );
}
