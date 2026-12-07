import React, { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import type { ScaffoldingProps } from '../types';
import { TText } from '../../../design/typography';

const INK = '#14110d';
const SOLAR = '#e85d2f';
const LABEL = 'rgba(20,17,13,0.7)';

// Pasted tape strips as [x0, y0, x1, y1, tilt°] fractions; seeds land on them.
const STRIPS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [0.08, 0.205, 0.72, 0.255, -0.6],
  [0.08, 0.33, 0.64, 0.43, 0.4],
  [0.08, 0.48, 0.86, 0.56, -0.3],
  [0.08, 0.61, 0.66, 0.67, 0.5],
];
const BOXES = ['CLASS', 'WORDS', 'OFFICE', 'FILED'];

// Telegram: a ruled delivery form with the message pasted on in paper strips
// and the receiving office's date cancellation struck in the corner.
export const TelegramScaffolding = memo(function TelegramScaffolding({ width, height }: ScaffoldingProps) {
  const m = width * 0.06;
  const boxTop = height * 0.115;
  const boxH = height * 0.05;
  const cell = (width - m * 2) / BOXES.length;
  const boxes = [
    `M ${m} ${boxTop} H ${width - m} V ${boxTop + boxH} H ${m} Z`,
    ...BOXES.slice(1).map((_, i) => `M ${m + cell * (i + 1)} ${boxTop} V ${boxTop + boxH}`),
  ].join(' ');
  const rules = [0.29, 0.46, 0.59, 0.71, 0.92].map((f) => `M ${m} ${height * f} H ${width - m}`).join(' ');

  const rcx = width * 0.76;
  const rcy = height * 0.82;
  const r = width * 0.13;
  const bars = [-0.35, 0, 0.35].map((o) => `M ${rcx - r * 2.3} ${rcy + r * o} H ${rcx - r * 1.08}`).join(' ');
  const fs = Math.max(6, width * 0.02);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height }}>
      <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Rect x={m} y={height * 0.1} width={width - m * 2} height={2} fill={SOLAR} />
        <Path d={boxes} fill="none" stroke="rgba(20,17,13,0.45)" strokeWidth={1} />
        <Path d={rules} fill="none" stroke="rgba(20,17,13,0.16)" strokeWidth={1} />
        {STRIPS.map(([a, b, c, d, tilt]) => {
          const x = width * a;
          const y = height * b;
          const w = width * (c - a);
          const h = height * (d - b);
          return (
            <G key={b} transform={`rotate(${tilt} ${x + w / 2} ${y + h / 2})`}>
              <Rect x={x} y={y} width={w} height={h} fill="#fcfaf4" stroke="rgba(20,17,13,0.14)" strokeWidth={1} />
            </G>
          );
        })}
        <G opacity={0.5}>
          <Circle cx={rcx} cy={rcy} r={r} fill="none" stroke={INK} strokeWidth={1.6} />
          <Circle cx={rcx} cy={rcy} r={r * 0.8} fill="none" stroke={INK} strokeWidth={1} />
          <Path d={bars} fill="none" stroke={INK} strokeWidth={1.6} />
        </G>
      </Svg>
      <View style={{ position: 'absolute', top: height * 0.045, left: m }}>
        <TText variant="monoSemi" style={{ fontSize: fs * 1.6, color: INK, letterSpacing: fs * 0.6 }}>TELEGRAM</TText>
      </View>
      {BOXES.map((label, i) => (
        <View key={label} style={{ position: 'absolute', top: boxTop + 3, left: m + cell * i + 4 }}>
          <TText variant="mono" style={{ fontSize: fs * 0.85, color: LABEL, letterSpacing: 1 }}>{label}</TText>
        </View>
      ))}
    </View>
  );
});
