import React from 'react';
import { View } from 'react-native';
import { useColors } from '../theme';
import { Eyebrow, TText } from '../typography';

/** Small labelled number for the stat row under a chart. */
export function ChartTile({ label, value, unit }: { label: string; value: string; unit?: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1 }}>
      <Eyebrow style={{ fontSize: 9 }}>{label}</Eyebrow>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3, marginTop: 2 }}>
        <TText variant="monoMedium" style={{ fontSize: 15, color: c.ink, letterSpacing: -0.3 }}>{value}</TText>
        {unit && <TText style={{ fontSize: 9.5, color: c.ink3 }}>{unit}</TText>}
      </View>
    </View>
  );
}
