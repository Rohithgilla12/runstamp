import React, { memo, useCallback, useMemo, useState } from 'react';
import { View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg';
import { Card } from '../atoms';
import { FONT } from '../fonts';
import { useColors } from '../theme';
import { TText } from '../typography';
import type { Units } from '../theme';
import { cumulativeKm } from '../../analytics/runDebrief';
import { fmtPace, fmtTime, paceUnit } from '../../lib/format';

interface Props {
  /** Speed samples in m/s, evenly spaced across the run. */
  speed: number[] | null;
  heartrate: number[] | null;
  altitude: number[] | null;
  durationSec: number;
  distanceKm: number;
  units: Units;
}

type LaneKey = 'pace' | 'hr' | 'elev';

interface LaneSpec {
  key: LaneKey;
  label: string;
  values: number[];
  /** Pace lanes draw faster (smaller s/km) higher. */
  invert: boolean;
  robust: boolean;
  format: (v: number) => string;
}

interface LaneGeometry extends LaneSpec {
  top: number;
  ys: number[];
  line: string;
  area: string | null;
  lo: number;
  hi: number;
}

const LABEL_H = 16;
const LANE_H = 44;
const LANE_GAP = 8;
const AXIS_H = 14;
const STOPPED_MPS = 0.5;

export function StackedStreamsCard({ speed, heartrate, altitude, durationSec, distanceKm, units }: Props) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const [fraction, setFraction] = useState<number | null>(null);

  const specs = useMemo<LaneSpec[]>(() => {
    const out: LaneSpec[] = [];
    if (speed && speed.length > 1) {
      const pace = speed.map((v) => (v >= STOPPED_MPS ? 1000 / v : Number.NaN));
      if (pace.some(Number.isFinite)) {
        out.push({ key: 'pace', label: `PACE ${paceUnit(units)}`, values: pace, invert: true, robust: true, format: (v) => fmtPace(v, units) });
      }
    }
    const hr = heartrate?.map((v) => (v > 0 ? v : Number.NaN));
    if (hr && hr.length > 1 && hr.some(Number.isFinite)) {
      out.push({ key: 'hr', label: 'HR bpm', values: hr, invert: false, robust: true, format: (v) => v.toFixed(0) });
    }
    if (altitude && altitude.length > 1) {
      out.push({ key: 'elev', label: 'ELEV m', values: altitude, invert: false, robust: false, format: (v) => v.toFixed(0) });
    }
    return out;
  }, [speed, heartrate, altitude, units]);

  const lanes = useMemo(() => (width > 0 ? layoutLanes(specs, width) : []), [specs, width]);
  const kmAt = useMemo(() => (speed ? cumulativeKm(speed, distanceKm) : null), [speed, distanceKm]);

  const height = specs.length * (LABEL_H + LANE_H + LANE_GAP) + AXIS_H;

  const onLayout = useCallback((e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width), []);
  const onTouch = useCallback(
    (e: GestureResponderEvent) => {
      if (width <= 0) return;
      setFraction(Math.min(1, Math.max(0, e.nativeEvent.locationX / width)));
    },
    [width],
  );

  const lineColor = useMemo<Record<LaneKey, string>>(() => ({ pace: c.ink, hr: c.accent, elev: c.ink3 }), [c.ink, c.accent, c.ink3]);
  const svgColors = useMemo<SvgColors>(
    () => ({ ...lineColor, line: c.line, fill: c.paper3, tick: c.ink3 }),
    [lineColor, c.line, c.paper3, c.ink3],
  );

  let readout = 'drag to read';
  if (fraction !== null) {
    readout = fmtTime(fraction * durationSec);
    if (kmAt) {
      const km = kmAt[Math.round(fraction * (kmAt.length - 1))];
      readout += units === 'mi' ? ` · mi ${(km / 1.609).toFixed(1)}` : ` · km ${km.toFixed(1)}`;
    }
  }

  return (
    <Card style={{ backgroundColor: c.paper2, paddingHorizontal: 12, paddingVertical: 11 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <TText variant="serifItalic" style={{ fontSize: 18, lineHeight: 20, color: c.ink }}>Through the run</TText>
        {specs.length > 0 && (
          <TText variant="mono" style={{ fontSize: 10, color: c.ink3 }}>{readout}</TText>
        )}
      </View>

      {specs.length === 0 ? (
        <TText style={{ fontSize: 12, color: c.ink3, marginTop: 8 }}>No pace, HR, or elevation stream for this run.</TText>
      ) : (
        <View onLayout={onLayout} style={{ marginTop: 8, height }}>
          {width > 0 && (
            <>
              <LanesSvg lanes={lanes} width={width} height={height} durationSec={durationSec} colors={svgColors} />
              {lanes.map((lane) => {
                const idx = fraction === null ? -1 : Math.round(fraction * (lane.values.length - 1));
                const v = idx >= 0 ? lane.values[idx] : Number.NaN;
                return (
                  <View
                    key={lane.key}
                    pointerEvents="none"
                    style={{ position: 'absolute', left: 0, right: 0, top: lane.top - LABEL_H, height: LABEL_H, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                  >
                    <TText variant="mono" style={{ fontSize: 8.5, letterSpacing: 0.8, color: c.ink3 }}>{lane.label}</TText>
                    {fraction === null ? (
                      <TText variant="mono" style={{ fontSize: 9, color: c.ink3 }}>
                        {lane.format(lane.lo)}–{lane.format(lane.hi)}
                      </TText>
                    ) : (
                      <TText variant="monoMedium" style={{ fontSize: 10, color: c.ink }}>
                        {Number.isFinite(v) ? lane.format(v) : '—'}
                      </TText>
                    )}
                  </View>
                );
              })}
              {fraction !== null && (
                <Cursor x={fraction * width} lanes={lanes} fraction={fraction} colors={lineColor} paper={c.paper} ink={c.ink} />
              )}
              <View
                style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={onTouch}
                onResponderMove={onTouch}
                accessibilityLabel="Pace, heart rate, and elevation through the run. Drag across to read values."
              />
            </>
          )}
        </View>
      )}
    </Card>
  );
}

interface SvgColors extends Record<LaneKey, string> { line: string; fill: string; tick: string }

// Memoised so a scrub frame re-renders only the cursor and readouts, never these paths.
const LanesSvg = memo(function LanesSvg({
  lanes, width, height, durationSec, colors,
}: { lanes: LaneGeometry[]; width: number; height: number; durationSec: number; colors: SvgColors }) {
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <Svg width={width} height={height}>
      {lanes.map((lane) => (
        <React.Fragment key={lane.key}>
          <Line x1={0} x2={width} y1={lane.top + LANE_H} y2={lane.top + LANE_H} stroke={colors.line} strokeWidth={1} />
          {lane.area && <Path d={lane.area} fill={colors.fill} />}
          <Path
            d={lane.line}
            fill="none"
            stroke={colors[lane.key]}
            strokeWidth={lane.key === 'elev' ? 1 : 1.4}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </React.Fragment>
      ))}
      {ticks.map((t, i) => (
        <SvgText
          key={t}
          x={t * width}
          y={height - 3}
          fontSize={8}
          fill={colors.tick}
          fontFamily={FONT.mono}
          textAnchor={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'}
        >
          {`${Math.round((t * durationSec) / 60)}′`}
        </SvgText>
      ))}
    </Svg>
  );
});

function Cursor({ x, lanes, fraction, colors, paper, ink }: {
  x: number; lanes: LaneGeometry[]; fraction: number; colors: Record<LaneKey, string>; paper: string; ink: string;
}) {
  const first = lanes[0];
  const last = lanes[lanes.length - 1];
  return (
    <>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: x - 0.5, top: first.top - 2, height: last.top + LANE_H - first.top + 2, width: 1, backgroundColor: ink, opacity: 0.5 }}
      />
      {lanes.map((lane) => {
        const y = lane.ys[Math.round(fraction * (lane.ys.length - 1))];
        if (!Number.isFinite(y)) return null;
        return (
          <View
            key={lane.key}
            pointerEvents="none"
            style={{ position: 'absolute', left: x - 3.5, top: y - 3.5, width: 7, height: 7, borderRadius: 3.5, backgroundColor: paper, borderWidth: 1.4, borderColor: colors[lane.key] }}
          />
        );
      })}
    </>
  );
}

function layoutLanes(specs: readonly LaneSpec[], width: number): LaneGeometry[] {
  return specs.map((spec, laneIndex) => {
    const top = laneIndex * (LABEL_H + LANE_H + LANE_GAP) + LABEL_H;
    const finite = spec.values.filter(Number.isFinite);
    const [lo, hi] = spec.robust ? [quantile(finite, 0.02), quantile(finite, 0.98)] : [Math.min(...finite), Math.max(...finite)];
    const span = Math.max(1e-6, hi - lo);
    const n = spec.values.length;
    const xs = (i: number) => (i / (n - 1)) * width;
    const ys = spec.values.map((v) => {
      if (!Number.isFinite(v)) return spec.invert ? top + LANE_H - 4 : Number.NaN;
      const t = (Math.min(hi, Math.max(lo, v)) - lo) / span;
      return spec.invert ? top + 4 + t * (LANE_H - 8) : top + LANE_H - 4 - t * (LANE_H - 8);
    });
    let line = '';
    ys.forEach((y, i) => {
      if (!Number.isFinite(y)) return;
      line += `${line ? 'L' : 'M'}${xs(i).toFixed(1)} ${y.toFixed(1)}`;
    });
    const area = spec.key === 'elev' && line ? `${line}L${width} ${top + LANE_H}L0 ${top + LANE_H}Z` : null;
    return { ...spec, top, ys, line, area, lo, hi };
  });
}

function quantile(values: readonly number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
}
