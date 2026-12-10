import React from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useColors } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import { distUnit } from '../../lib/format';
import { fmtRecapDist, type CityKm } from '../../lib/yearStats';
import { Heading, PAPER, useRise, type PanelProps } from './shared';

const SHOWN = 6;

export function PlacesPanel({ active, reduceMotion, recap, units }: PanelProps) {
  const { cities } = recap;
  const shown = cities.slice(0, SHOWN);
  const more = cities.length - shown.length;
  const headingStyle = useRise(active, reduceMotion);
  const moreStyle = useRise(active, reduceMotion, 140 + SHOWN * 70);

  return (
    <View style={{ flex: 1, paddingHorizontal: 32, justifyContent: 'center' }}>
      <Animated.View style={headingStyle}>
        <Heading eyebrow="PASSPORT" lead={String(cities.length)} tail={cities.length === 1 ? 'city.' : 'cities.'} />
      </Animated.View>

      <View style={{ marginTop: 32 }}>
        {shown.map((city, i) => (
          <CityRow key={city.key} city={city} index={i} units={units} active={active} reduceMotion={reduceMotion} />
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

function CityRow({ city, index, units, active, reduceMotion }: {
  city: CityKm;
  index: number;
  units: 'km' | 'mi';
  active: boolean;
  reduceMotion: boolean;
}) {
  const c = useColors();
  const style = useRise(active, reduceMotion, 140 + index * 70);
  return (
    <Animated.View
      style={[{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderTopColor: PAPER.hairline }, style]}
    >
      <TText variant="mono" style={{ width: 30, fontSize: 11, color: PAPER.soft }}>
        {String(index + 1).padStart(2, '0')}
      </TText>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <TText variant="serifItalic" numberOfLines={1} style={{ fontSize: 22, lineHeight: 26, color: c.paper }}>
          {city.city}
        </TText>
        {city.country ? (
          <Eyebrow numberOfLines={1} style={{ color: PAPER.soft, fontSize: 9, marginTop: 2 }}>{city.country}</Eyebrow>
        ) : null}
      </View>
      <TText variant="monoMedium" style={{ fontSize: 18, color: c.paper, letterSpacing: -0.4 }}>
        {fmtRecapDist(city.km, units)}
      </TText>
      <TText style={{ fontSize: 12, color: PAPER.mid, marginLeft: 4, width: 18 }}>{distUnit(units)}</TText>
    </Animated.View>
  );
}
