import React, { useMemo } from 'react';
import { View, type ViewStyle } from 'react-native';
import { DEFAULT_HR_MAX, DEFAULT_HR_RESTING, zoneBounds } from '../../analytics/hrZones';
import { zoneMinutes } from '../../analytics/runDebrief';
import { useColors } from '../../design/theme';
import { TText } from '../../design/typography';
import { useAccount } from '../../state/useAccount';
import { DebriefCard } from './DebriefCard';

const BAR_MAX_PCT = 68;

export function TimeInZonesCard({ heartrate, durationSec }: { heartrate: number[] | null; durationSec: number }) {
  const c = useColors();
  const { me } = useAccount();
  const hrMax = me?.hrMax ?? DEFAULT_HR_MAX;
  const hrResting = me?.hrResting ?? DEFAULT_HR_RESTING;
  const usingDefaults = !me?.hrMax && !me?.hrResting;

  const zones = useMemo(
    () => (heartrate ? zoneMinutes(heartrate, durationSec, zoneBounds(hrMax, hrResting)) : null),
    [heartrate, durationSec, hrMax, hrResting],
  );
  if (!zones) return null;

  const longest = Math.max(...zones.map((z) => z.minutes), 1e-6);
  const fills: ViewStyle[] = [
    { backgroundColor: c.paper3, borderWidth: 1, borderColor: c.line },
    { backgroundColor: c.ink, opacity: 0.25 },
    { backgroundColor: c.ink, opacity: 0.45 },
    { backgroundColor: c.ink, opacity: 0.68 },
    { backgroundColor: c.ink, opacity: 0.92 },
  ];

  return (
    <DebriefCard
      title="Time in zones"
      caption={`${usingDefaults ? 'default ' : ''}max ${hrMax} · rest ${hrResting}`}
    >
      <View style={{ marginTop: 8, gap: 5 }}>
        {zones.map((z, i) => {
          const mins = z.minutes > 0 && z.minutes < 1 ? '<1' : String(Math.round(z.minutes));
          return (
            <View
              key={z.zone}
              style={{ flexDirection: 'row', alignItems: 'center', height: 14 }}
              accessible
              accessibilityLabel={`Zone ${z.zone}, ${z.low} to ${z.high} bpm, ${mins} minutes, ${Math.round(z.pct)} percent`}
            >
              <TText variant="mono" style={{ width: 24, fontSize: 9, color: c.ink3 }}>Z{z.zone}</TText>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={[
                    { height: 10, borderRadius: 2, width: `${(z.minutes / longest) * BAR_MAX_PCT}%`, minWidth: z.minutes > 0 ? 2 : 0 },
                    fills[i],
                  ]}
                />
                <TText variant="mono" style={{ fontSize: 9, color: c.ink, marginLeft: 5 }}>
                  {mins}′ <TText variant="mono" style={{ fontSize: 9, color: c.ink3 }}>{Math.round(z.pct)}%</TText>
                </TText>
              </View>
            </View>
          );
        })}
      </View>
    </DebriefCard>
  );
}
