import React, { memo } from 'react';
import { View } from 'react-native';
import Svg, { Line, Path, Rect } from 'react-native-svg';
import type { ScaffoldingProps } from '../types';
import { SPLIT_TOP_FRACTION } from '../../layers';
import { TText } from '../../../design/typography';

const INK = '#14110d';
const SOLAR = '#e85d2f';
const LABEL = 'rgba(20,17,13,0.7)';

// Field notes: kraft pocket-notebook cover with a stapled spine and a ruled
// paper label up top; the map shows faintly through the kraft below.
export const FieldNotesScaffolding = memo(function FieldNotesScaffolding({ width, height }: ScaffoldingProps) {
  const spine = width * 0.035;
  const staple = Math.max(2, width * 0.008);
  const stapleLen = height * 0.06;
  const staples = [0.25, 0.75]
    .map((f) => `M ${spine - staple / 2} ${height * f - stapleLen / 2} h ${staple} v ${stapleLen} h ${-staple} Z`)
    .join(' ');
  const bx0 = width * 0.12;
  const bx1 = width * 0.88;
  const by0 = height * 0.07;
  const by1 = height * 0.46;
  const rules = [0.255, 0.35].map((f) => `M ${bx0 + width * 0.04} ${height * f} H ${bx1 - width * 0.04}`).join(' ');
  const seam = height * SPLIT_TOP_FRACTION;
  const fs = Math.max(6, width * 0.019);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height }}>
      <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Line x1={spine} y1={0} x2={spine} y2={height} stroke="rgba(20,17,13,0.22)" strokeWidth={1} />
        <Path d={staples} fill="rgba(20,17,13,0.45)" />
        <Rect x={bx0} y={by0} width={bx1 - bx0} height={by1 - by0} rx={2} fill="#f4efe4" stroke="rgba(20,17,13,0.5)" strokeWidth={1} />
        <Path d={rules} fill="none" stroke="rgba(20,17,13,0.22)" strokeWidth={1} />
        <Line x1={bx0} y1={seam} x2={bx1} y2={seam} stroke="rgba(20,17,13,0.2)" strokeWidth={1} strokeDasharray="2 4" />
      </Svg>
      <View style={{ position: 'absolute', top: by0 + height * 0.018, left: bx0, right: width - bx1, alignItems: 'center' }}>
        <TText variant="monoSemi" style={{ fontSize: fs * 1.2, color: INK, letterSpacing: fs * 0.45 }}>RUN LOG</TText>
        <View style={{ width: width * 0.06, height: 2, backgroundColor: SOLAR, marginTop: 4 }} />
      </View>
      <View style={{ position: 'absolute', top: height * 0.255 + 3, left: bx0 + width * 0.04 }}>
        <TText variant="mono" style={{ fontSize: fs * 0.85, color: LABEL, letterSpacing: 1 }}>WHERE</TText>
      </View>
      <View style={{ position: 'absolute', top: height * 0.35 + 3, left: bx0 + width * 0.04 }}>
        <TText variant="mono" style={{ fontSize: fs * 0.85, color: LABEL, letterSpacing: 1 }}>WHEN · PACE · TIME</TText>
      </View>
    </View>
  );
});
