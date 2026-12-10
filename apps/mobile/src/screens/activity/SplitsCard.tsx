import React, { useCallback, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { splitSummary, type SplitLeg } from '../../analytics/runDebrief';
import { FONT } from '../../design/fonts';
import { useColors, type Units } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import { fmtPace } from '../../lib/format';
import { DebriefCard } from './DebriefCard';

const H = 92;
const BASE = 72;
const BAR_MIN = 10;
const BAR_MAX = 62;
const CLIMB_MAX_PX = 28;

export function SplitsCard({ legs, climb, units, fromStreams = false }: { legs: SplitLeg[]; climb: number[] | null; units: Units; fromStreams?: boolean }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width), []);
  const summary = useMemo(() => splitSummary(legs), [legs]);

  if (!summary) {
    return (
      <DebriefCard title="Splits">
        <TText style={{ fontSize: 12, color: c.ink3, marginTop: 8 }}>No splits for this run.</TText>
      </DebriefCard>
    );
  }

  const whole = legs.filter((l) => l.km >= 0.5).map((l) => l.secPerKm);
  const paces = whole.length > 0 ? whole : legs.map((l) => l.secPerKm);
  const mn = Math.min(...paces) - 5;
  const mx = Math.max(...paces) + 5;
  const barH = (sec: number) => BAR_MIN + ((mx - Math.min(mx, Math.max(mn, sec))) / (mx - mn)) * (BAR_MAX - BAR_MIN);
  const maxClimb = climb ? Math.max(...climb) : 0;
  // Below 25 m the climb bars keep a fixed scale so a flat run doesn't draw tall hills.
  const climbScale = CLIMB_MAX_PX / Math.max(25, maxClimb);
  const bw = width / legs.length;
  const labelEvery = legs.length > 15 ? 5 : legs.length > 10 ? 2 : 1;
  const spread = summary.spreadSec === null ? null : Math.round(summary.spreadSec * (units === 'mi' ? 1.609 : 1));

  return (
    <DebriefCard title="Splits" caption={[fromStreams ? 'from GPS speed' : null, spread === null ? null : `spread ±${spread} s`].filter(Boolean).join(' · ') || undefined}>
      <View onLayout={onLayout} style={{ marginTop: 8, height: H }}>
        {width > 0 && (
          <Svg width={width} height={H}>
            {legs.map((leg, i) => {
              const climbH = climb ? climb[i] * climbScale : 0;
              const h = barH(leg.secPerKm);
              const barW = Math.max(2, bw * 0.56);
              const fastest = i === summary.fastestIndex;
              return (
                <React.Fragment key={i}>
                  {climbH > 0 && <Rect x={i * bw + bw * 0.08} y={BASE - climbH} width={bw * 0.84} height={climbH} fill={c.paper3} />}
                  <Rect
                    x={i * bw + (bw - barW) / 2}
                    y={BASE - h}
                    width={barW}
                    height={h}
                    rx={1.5}
                    fill={fastest ? c.accent : c.ink}
                    opacity={fastest ? 1 : leg.km < 0.5 ? 0.4 : 0.82}
                  />
                  {leg.km === 1 && (i === 0 || leg.k % labelEvery === 0) && (
                    <SvgText x={i * bw + bw / 2} y={H - 4} fontSize={8} textAnchor="middle" fill={c.ink3} fontFamily={FONT.mono}>
                      {String(leg.k)}
                    </SvgText>
                  )}
                </React.Fragment>
              );
            })}
            <Line x1={0} x2={width} y1={BASE - barH(summary.avgSecPerKm)} y2={BASE - barH(summary.avgSecPerKm)} stroke={c.ink3} strokeDasharray="3 3" />
            <Line x1={0} x2={width} y1={BASE} y2={BASE} stroke={c.line} />
          </Svg>
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <Swatch color={c.ink} label="pace" />
        {climb && <Swatch color={c.paper3} border={c.line} label="climb per km (est.)" />}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Svg width={12} height={2}>
            <Line x1={0} x2={12} y1={1} y2={1} stroke={c.ink3} strokeDasharray="3 2" />
          </Svg>
          <TText style={{ fontSize: 9.5, color: c.ink3 }}>run average</TText>
        </View>
      </View>

      <View style={{ marginTop: 10 }}>
        <View style={{ flexDirection: 'row', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <Eyebrow style={{ width: 48, fontSize: 9 }}>KM</Eyebrow>
          <Eyebrow style={{ flex: 1, fontSize: 9 }}>PACE</Eyebrow>
          <Eyebrow style={{ width: 48, fontSize: 9, textAlign: 'right' }}>HR</Eyebrow>
          {climb && <Eyebrow style={{ width: 56, fontSize: 9, textAlign: 'right' }}>CLIMB</Eyebrow>}
        </View>
        {legs.map((leg, i) => {
          const fastest = i === summary.fastestIndex;
          return (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 5, borderBottomWidth: i === legs.length - 1 ? 0 : 1, borderBottomColor: c.line2 }}>
              <TText variant="mono" style={{ width: 48, fontSize: 12, color: c.ink3 }}>
                {leg.km === 1 ? String(leg.k) : `${leg.km.toFixed(2)}`}
              </TText>
              <TText variant={fastest ? 'monoMedium' : 'mono'} style={{ flex: 1, fontSize: 12, color: fastest ? c.accent : c.ink }}>
                {fmtPace(leg.secPerKm, units)}
              </TText>
              <TText variant="mono" style={{ width: 48, fontSize: 12, color: c.ink2, textAlign: 'right' }}>
                {leg.hr > 0 ? String(Math.round(leg.hr)) : '—'}
              </TText>
              {climb && (
                <TText variant="mono" style={{ width: 56, fontSize: 12, color: c.ink3, textAlign: 'right' }}>
                  +{Math.round(climb[i])} m
                </TText>
              )}
            </View>
          );
        })}
      </View>
    </DebriefCard>
  );
}

function Swatch({ color, border, label }: { color: string; border?: string; label: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color, borderWidth: border ? 1 : 0, borderColor: border }} />
      <TText style={{ fontSize: 9.5, color: c.ink3 }}>{label}</TText>
    </View>
  );
}
