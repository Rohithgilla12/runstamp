import React, { memo } from 'react';
import { View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import type { ScaffoldingProps } from '../types';
import { TICKET_TOP_FRACTION } from '../../layers';
import { TText } from '../../../design/typography';

const INK = '#14110d';
const SOLAR = '#e85d2f';
const RULE = 'rgba(20,17,13,0.4)';

// Fixed bar widths (in module units) so the barcode is identical on every render.
const BARS = [2, 1, 1, 3, 1, 2, 2, 1, 1, 1, 3, 2, 1, 2, 1, 1, 3, 1, 2, 1, 1, 2, 3, 1, 1, 2, 1, 3, 1, 2];

// Receipt: a till slip on an ink ground, zigzag-torn top and bottom, dotted
// leaders between stat lines, a barcode, and the route printed at the foot.
export const ReceiptScaffolding = memo(function ReceiptScaffolding({ width, height }: ScaffoldingProps) {
  const x0 = width * 0.1;
  const x1 = width * 0.9;
  const top = height * 0.03;
  const bottom = height - Math.max(6, height * 0.012);
  const tooth = Math.min(8, width * 0.02);
  const teeth = Math.max(8, Math.round((x1 - x0) / (width * 0.035)));
  const step = (x1 - x0) / teeth;

  let topEdge = '';
  let bottomEdge = '';
  for (let i = 1; i <= teeth; i++) {
    topEdge += ` L ${x0 + step * (i - 0.5)} ${top} L ${x0 + step * i} ${top + tooth}`;
    bottomEdge += ` L ${x1 - step * (i - 0.5)} ${bottom} L ${x1 - step * i} ${bottom - tooth}`;
  }
  const mask = `M 0 0 H ${width} V ${height} H 0 Z M ${x0} ${top + tooth}${topEdge} L ${x1} ${bottom - tooth}${bottomEdge} Z`;

  const unitTotal = BARS.reduce((a, b) => a + b, 0) + BARS.length;
  const barW = width * 0.56;
  const unit = barW / unitTotal;
  const barTop = height * 0.70;
  const barH = height * 0.05;
  let bx = (width - barW) / 2;
  let barcode = '';
  for (let i = 0; i < BARS.length; i++) {
    const bw = BARS[i] * unit;
    if (i % 2 === 0) barcode += `M ${bx} ${barTop} h ${bw} v ${barH} h ${-bw} Z `;
    bx += bw + unit;
  }

  const rx0 = width * 0.15;
  const rx1 = width * 0.85;
  const dotted = [0.27, 0.45, 0.58];
  const fs = Math.max(7, width * 0.022);
  const seam = height * TICKET_TOP_FRACTION;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height }}>
      <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Path d={mask} fill={INK} fillRule="evenodd" />
        {dotted.map((f) => (
          <Line key={f} x1={rx0} y1={height * f} x2={rx1} y2={height * f} stroke={RULE} strokeWidth={1} strokeDasharray="1 3" />
        ))}
        <Line x1={rx0} y1={height * 0.635} x2={rx1} y2={height * 0.635} stroke={INK} strokeWidth={1} />
        <Line x1={rx0} y1={height * 0.645} x2={rx1} y2={height * 0.645} stroke={INK} strokeWidth={1} />
        <Path d={barcode} fill={INK} />
        <Line x1={rx0} y1={seam} x2={rx1} y2={seam} stroke={RULE} strokeWidth={1} strokeDasharray="4 3" />
      </Svg>
      <View style={{ position: 'absolute', top: height * 0.055, left: 0, right: 0, alignItems: 'center' }}>
        <TText variant="monoSemi" style={{ fontSize: fs * 1.35, color: INK, letterSpacing: fs * 0.5 }}>RUNSTAMP</TText>
        <View style={{ width: width * 0.08, height: 2, backgroundColor: SOLAR, marginTop: 4 }} />
        <TText variant="mono" style={{ fontSize: fs, color: 'rgba(20,17,13,0.7)', letterSpacing: 1.2, marginTop: 4 }}>CUSTOMER COPY</TText>
      </View>
      <View style={{ position: 'absolute', top: barTop + barH + 4, left: 0, right: 0, alignItems: 'center' }}>
        <TText variant="mono" style={{ fontSize: fs * 0.9, color: 'rgba(20,17,13,0.7)', letterSpacing: 1.2 }}>KEEP FOR YOUR RECORDS</TText>
      </View>
    </View>
  );
});
