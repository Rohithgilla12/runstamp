import React, { memo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import type { ScaffoldingProps } from '../types';
import { TText } from '../../../design/typography';

const LINE = '#dce8f2';
const SHEET = '#163c63';
const LABEL = 'rgba(220,232,242,0.7)';

// Blueprint: the route drawn as a plan on a gridded technical sheet, with a
// border, a north arrow and a title block in the bottom-right corner.
export const BlueprintScaffolding = memo(function BlueprintScaffolding({ width, height }: ScaffoldingProps) {
  const m = width * 0.04;
  const s = width / 16;
  let minor = '';
  let major = '';
  for (let i = 1; i * s < width; i++) {
    const d = `M ${i * s} 0 V ${height} `;
    if (i % 4 === 0) major += d; else minor += d;
  }
  for (let j = 1; j * s < height; j++) {
    const d = `M 0 ${j * s} H ${width} `;
    if (j % 4 === 0) major += d; else minor += d;
  }

  const tx = width * 0.5;
  const tr = width - m * 1.6;
  const ty = height * 0.78;
  const tb = height - m * 1.6;
  const split = ty + (tb - ty) * 0.62;
  const block = [
    `M ${tx} ${split} H ${tr}`,
    `M ${tx + (tr - tx) * 0.5} ${split} V ${tb}`,
  ].join(' ');

  const nx = width - m * 3.2;
  const ny = m * 3.4;
  const na = width * 0.035;
  const north = `M ${nx} ${ny - na} L ${nx + na * 0.45} ${ny + na * 0.6} L ${nx} ${ny + na * 0.25} L ${nx - na * 0.45} ${ny + na * 0.6} Z`;

  const fs = Math.max(6, width * 0.019);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height }}>
      <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Path d={minor} stroke={LINE} strokeWidth={0.5} opacity={0.1} />
        <Path d={major} stroke={LINE} strokeWidth={0.6} opacity={0.22} />
        <Rect x={m} y={m} width={width - m * 2} height={height - m * 2} fill="none" stroke={LINE} strokeWidth={1.2} opacity={0.8} />
        <Rect x={m * 1.6} y={m * 1.6} width={width - m * 3.2} height={height - m * 3.2} fill="none" stroke={LINE} strokeWidth={0.6} opacity={0.5} />
        <Rect x={tx} y={ty} width={tr - tx} height={tb - ty} fill={SHEET} stroke={LINE} strokeWidth={1} />
        <Path d={block} stroke={LINE} strokeWidth={0.8} opacity={0.7} />
        <Path d={north} fill={LINE} opacity={0.85} />
      </Svg>
      <View style={{ position: 'absolute', top: ny + na * 0.8, left: nx - 10, width: 20, alignItems: 'center' }}>
        <TText variant="monoMedium" style={{ fontSize: fs, color: LINE }}>N</TText>
      </View>
      <View style={{ position: 'absolute', top: ty + 3, left: tx + 5 }}>
        <TText variant="mono" style={{ fontSize: fs * 0.85, color: LABEL, letterSpacing: 1 }}>PLAN</TText>
      </View>
      <View style={{ position: 'absolute', top: split + 3, left: tx + (tr - tx) * 0.5 + 5 }}>
        <TText variant="mono" style={{ fontSize: fs * 0.85, color: LABEL, letterSpacing: 1 }}>SCALE</TText>
        <TText variant="monoMedium" style={{ fontSize: fs, color: LINE, letterSpacing: 1 }}>NTS</TText>
      </View>
    </View>
  );
});
