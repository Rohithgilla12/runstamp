import React, { memo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import type { ScaffoldingProps } from '../types';
import { TText } from '../../../design/typography';

const INK = '#14110d';
const SOLAR = '#e85d2f';
const EDGE = 'rgba(243,237,226,0.55)';

// Contact sheet: the photo printed as one frame on black, neighbouring frames
// clipped at the edges, edge numbers, and a grease-pencil loop marking the pick.
export const ContactSheetScaffolding = memo(function ContactSheetScaffolding({ width, height }: ScaffoldingProps) {
  const x0 = width * 0.08;
  const x1 = width * 0.92;
  const y0 = height * 0.1;
  const y1 = height * 0.57;
  const gap = Math.max(6, height * 0.018);
  const mask = `M 0 0 H ${width} V ${height} H 0 Z M ${x0} ${y0} H ${x1} V ${y1} H ${x0} Z`;

  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = (x1 - x0) * 0.53;
  const ry = (y1 - y0) * 0.56;
  const k = 0.552;
  // Hand-drawn loop: one lap of an ellipse that overshoots its start.
  const loop = [
    `M ${cx - rx * 0.2} ${cy - ry * 1.02}`,
    `C ${cx + rx * k} ${cy - ry * 1.04} ${cx + rx} ${cy - ry * k} ${cx + rx} ${cy}`,
    `C ${cx + rx} ${cy + ry * k} ${cx + rx * k} ${cy + ry} ${cx} ${cy + ry}`,
    `C ${cx - rx * k} ${cy + ry} ${cx - rx * 1.02} ${cy + ry * k} ${cx - rx * 1.02} ${cy}`,
    `C ${cx - rx * 1.02} ${cy - ry * k} ${cx - rx * 0.62} ${cy - ry * 0.96} ${cx + rx * 0.15} ${cy - ry * 0.94}`,
  ].join(' ');

  const tri = Math.max(3, width * 0.01);
  const arrows = [
    `M ${x0} ${y0 - gap * 1.6} l ${tri} ${tri * 0.6} l ${-tri} ${tri * 0.6} Z`,
    `M ${x0} ${y1 + gap * 0.55} l ${tri} ${tri * 0.6} l ${-tri} ${tri * 0.6} Z`,
  ].join(' ');

  const fs = Math.max(6, width * 0.02);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height }}>
      <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Path d={mask} fill={INK} fillRule="evenodd" />
        <Rect x={x0} y={-height} width={x1 - x0} height={height + y0 - gap * 2.4} fill="#26221d" />
        <Rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="none" stroke="rgba(243,237,226,0.18)" strokeWidth={1} />
        <Path d={arrows} fill={EDGE} />
        <Path d={loop} fill="none" stroke={SOLAR} strokeWidth={Math.max(2, width * 0.008)} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} transform={`rotate(-3 ${cx} ${cy})`} />
      </Svg>
      <EdgeNumber text="13A" size={fs} left={x0 + tri * 1.8} top={y0 - gap * 1.6 - fs * 0.25} />
      <EdgeNumber text="14" size={fs} right={width - x1} top={y0 - gap * 1.6 - fs * 0.25} />
      <EdgeNumber text="14A" size={fs} left={x0 + tri * 1.8} top={y1 + gap * 0.55 - fs * 0.25} />
      <EdgeNumber text="15" size={fs} right={width - x1} top={y1 + gap * 0.55 - fs * 0.25} />
    </View>
  );
});

function EdgeNumber({ text, size, top, left, right }: { text: string; size: number; top: number; left?: number; right?: number }) {
  return (
    <View style={{ position: 'absolute', top, left, right }}>
      <TText variant="mono" style={{ fontSize: size, color: EDGE, letterSpacing: size * 0.2 }}>{text}</TText>
    </View>
  );
}
