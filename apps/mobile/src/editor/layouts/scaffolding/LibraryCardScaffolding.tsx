import React, { memo } from 'react';
import { View } from 'react-native';
import Svg, { Line, Path, Rect } from 'react-native-svg';
import type { ScaffoldingProps } from '../types';
import { TText } from '../../../design/typography';

const INK = '#14110d';
const SOLAR = '#e85d2f';
const LABEL = 'rgba(20,17,13,0.7)';

// Library card: manila borrower's card with a call-number box, a title line,
// and a date-due ledger whose first row holds this run; the rest wait.
export const LibraryCardScaffolding = memo(function LibraryCardScaffolding({ width, height }: ScaffoldingProps) {
  const m = width * 0.06;
  const colX = width * 0.36;
  const headTop = height * 0.43;
  const headBottom = height * 0.475;
  const rows = [0.56, 0.64, 0.72, 0.80, 0.88];
  const ledger = [
    `M ${m} ${headTop} H ${width - m}`,
    ...rows.map((f) => `M ${m} ${height * f} H ${width - m}`),
    `M ${colX} ${headTop} V ${height * 0.95}`,
  ].join(' ');
  const fs = Math.max(6, width * 0.02);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height }}>
      <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Rect x={m * 0.5} y={m * 0.5} width={width - m} height={height - m} fill="none" stroke="rgba(20,17,13,0.25)" strokeWidth={1} />
        <Rect x={m} y={height * 0.05} width={width * 0.2} height={height * 0.07} fill="none" stroke="rgba(20,17,13,0.45)" strokeWidth={1} />
        <Line x1={width * 0.32} y1={height * 0.2} x2={width - m} y2={height * 0.2} stroke="rgba(20,17,13,0.35)" strokeWidth={1} />
        <Path d={ledger} fill="none" stroke="rgba(20,17,13,0.28)" strokeWidth={1} />
        <Line x1={m} y1={headBottom} x2={width - m} y2={headBottom} stroke={SOLAR} strokeWidth={1.2} />
        <Line x1={m} y1={headBottom + 3} x2={width - m} y2={headBottom + 3} stroke={SOLAR} strokeWidth={1.2} />
      </Svg>
      <View style={{ position: 'absolute', top: height * 0.05, left: m, width: width * 0.2, height: height * 0.07, alignItems: 'center', justifyContent: 'center' }}>
        <TText variant="monoMedium" style={{ fontSize: fs * 1.1, color: INK, letterSpacing: 0.5 }}>796.42</TText>
        <TText variant="mono" style={{ fontSize: fs * 0.9, color: LABEL, letterSpacing: 1 }}>RUN</TText>
      </View>
      <View style={{ position: 'absolute', top: height * 0.2 - fs * 1.4, left: m }}>
        <TText variant="mono" style={{ fontSize: fs, color: LABEL, letterSpacing: 1.2 }}>TITLE</TText>
      </View>
      <View style={{ position: 'absolute', top: headTop + (headBottom - headTop) / 2 - fs * 0.7, left: m, width: colX - m, alignItems: 'center' }}>
        <TText variant="mono" style={{ fontSize: fs, color: LABEL, letterSpacing: 1.2 }}>DATE DUE</TText>
      </View>
      <View style={{ position: 'absolute', top: headTop + (headBottom - headTop) / 2 - fs * 0.7, left: colX, right: m, alignItems: 'center' }}>
        <TText variant="mono" style={{ fontSize: fs, color: LABEL, letterSpacing: 1.2 }}>BORROWER</TText>
      </View>
    </View>
  );
});
