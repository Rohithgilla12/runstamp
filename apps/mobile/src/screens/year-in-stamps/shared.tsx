import React, { useEffect } from 'react';
import { View } from 'react-native';
import {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { paletteFor, useColors } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import type { Activity } from '../../data/models';
import type { CatalogStamp } from '../../state/useStamps';
import type { RecapPanel, YearRecap } from '../../lib/yearStats';

export const PAGE_EASE = Easing.bezier(0.22, 1, 0.36, 1);

// The recap always sits on the dark ink ground, whatever the app theme, so
// moss and ink3 come from the dark palette where they hold contrast.
export const GROUND = paletteFor({ dark: true, accent: 'solar', units: 'km' });

export const PAPER = {
  strong: 'rgba(243,237,226,0.75)',
  mid: 'rgba(243,237,226,0.55)',
  soft: 'rgba(243,237,226,0.45)',
  faint: 'rgba(243,237,226,0.12)',
  hairline: 'rgba(243,237,226,0.10)',
} as const;

export interface PanelProps {
  kind: RecapPanel;
  active: boolean;
  reduceMotion: boolean;
  recap: YearRecap;
  earnedThisYear: CatalogStamp[];
  topRun: Activity | null;
  units: 'km' | 'mi';
}

/** 0 → 1 each time the panel becomes active; pinned at 1 under Reduce Motion. */
export function useEntrance(active: boolean, reduceMotion: boolean, delay = 0, duration = 560): SharedValue<number> {
  const t = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (!active) return;
    if (reduceMotion) {
      t.value = 1;
      return;
    }
    t.value = 0;
    t.value = withDelay(delay, withTiming(1, { duration, easing: PAGE_EASE }));
  }, [active, reduceMotion, delay, duration, t]);
  return t;
}

export function useRise(active: boolean, reduceMotion: boolean, delay = 0) {
  const t = useEntrance(active, reduceMotion, delay);
  return useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateY: 14 * (1 - t.value) }] }));
}

export function Heading({ eyebrow, lead, tail }: { eyebrow: string; lead: string; tail: string }) {
  const c = useColors();
  return (
    <View>
      <Eyebrow style={{ color: PAPER.mid }}>{eyebrow}</Eyebrow>
      <TText variant="serif" style={{ fontSize: 28, lineHeight: 32, color: c.paper, marginTop: 8 }}>
        {lead}{' '}
        <TText variant="serifItalic" style={{ fontSize: 28, color: c.paper }}>{tail}</TText>
      </TText>
    </View>
  );
}

export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export function toUnits(km: number, units: 'km' | 'mi'): number {
  return units === 'mi' ? km / 1.609 : km;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "12 Apr" in local time. */
export function fmtDayMonth(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
