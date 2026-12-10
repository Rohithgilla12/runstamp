import React, { useCallback, useMemo } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { distUnit, fmtDist, fmtPace, fmtTime, paceUnit } from '../lib/format';
import { useAppState } from '../state/AppState';
import { useAuth } from '../state/AuthContext';
import { useActivities } from '../state/useActivities';
import { useActivityStreams } from '../state/useActivityStreams';
import { useActivityDetail } from '../state/useActivityDetail';
import { renameActivity } from '../services/activityEdit';
import { useColors, useTheme } from '../design/theme';
import { Eyebrow, TText } from '../design/typography';
import { Button, Chip } from '../design/atoms';
import { Icon } from '../design/Icon';
import { RouteMap } from '../design/RouteMap';
import { StackedStreamsCard } from '../design/charts/StackedStreamsCard';
import { parseValueStream } from '../analytics/streamData';
import { climbPerKm, pacingHalves, splitLegs, splitsFromStreams } from '../analytics/runDebrief';
import { TimeInZonesCard } from './activity/TimeInZonesCard';
import { PacingDriftRow } from './activity/PacingDriftRow';
import { SplitsCard } from './activity/SplitsCard';
import { SimilarRunsCard } from './activity/SimilarRunsCard';
import type { RootStackProps } from '../nav/types';

export function ActivityScreen({ route, navigation }: RootStackProps<'Activity'>) {
  const c = useColors();
  const { dark } = useTheme();
  const { units } = useAppState();
  const insets = useSafeAreaInsets();
  const id = route.params?.id;
  const { activities, loading, refresh: refreshActivities } = useActivities();
  const run = id ? activities.find((a) => a.id === id) : activities[0];
  const { route: realRoute, rawLatLng: realRawLatLng, streams } = useActivityStreams(run?.id ?? null);
  const { detail, splits: liveSplits, canonicalize } = useActivityDetail(run?.id ?? null);
  const { getIdToken } = useAuth();
  const handleRename = useCallback(() => {
    if (!run) return;
    Alert.prompt(
      'Rename run',
      'Override the title from Strava / Apple Health. This stays on Runstamp.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save',
          onPress: async (text?: string) => {
            const next = (text ?? '').trim();
            if (!next || next === run.title) return;
            try {
              const idToken = await getIdToken();
              await renameActivity(run.id, next, idToken);
              await refreshActivities();
            } catch (e) {
              Alert.alert('Couldn’t rename', e instanceof Error ? e.message : 'unknown');
            }
          },
        },
      ],
      'plain-text',
      run.title,
    );
  }, [run, getIdToken, refreshActivities]);
  const heartrate = useMemo(
    () => parseValueStream(streams.heartrate?.data) ?? run?.streamHr ?? null,
    [streams.heartrate, run?.streamHr],
  );
  const speed = useMemo(
    () => parseValueStream(streams.speed?.data) ?? run?.streamPace?.map((p) => (p > 0 ? 1000 / p : 0)) ?? null,
    [streams.speed, run?.streamPace],
  );
  const altitude = useMemo(() => parseValueStream(streams.altitude?.data), [streams.altitude]);
  const distanceKm = run?.distance ?? 0;
  const deviceSplits = liveSplits ?? run?.splits ?? null;
  const streamSplits = useMemo(
    () => (deviceSplits || !speed ? null : splitsFromStreams(speed, heartrate, run?.seconds ?? 0, distanceKm)),
    [deviceSplits, speed, heartrate, run?.seconds, distanceKm],
  );
  const splits = deviceSplits ?? streamSplits;
  const legs = useMemo(() => splitLegs(splits ?? [], distanceKm), [splits, distanceKm]);
  const halves = useMemo(() => pacingHalves(legs, speed), [legs, speed]);
  const climb = useMemo(
    () => (altitude && speed && legs.length > 0 ? climbPerKm(altitude, speed, distanceKm, legs.length) : null),
    [altitude, speed, distanceKm, legs.length],
  );

  if (!run) {
    return (
      <View style={{ flex: 1, backgroundColor: c.paper, paddingTop: insets.top + 8 }}>
        <View style={{ paddingHorizontal: 14, flexDirection: 'row' }}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={{
              width: 38, height: 38, borderRadius: 12, backgroundColor: c.paper2,
              borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center'
            }}
          >
            <Icon.back size={20} color={c.ink} />
          </Pressable>
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <Eyebrow style={{ color: c.ink3 }}>{loading ? 'LOADING…' : 'NOT FOUND'}</Eyebrow>
          <TText variant="serif" style={{ fontSize: 24, color: c.ink, marginTop: 8, textAlign: 'center' }}>
            {loading ? 'Fetching your run…' : 'This run isn’t here yet.'}
          </TText>
          {!loading && (
            <TText style={{ fontSize: 13, color: c.ink3, marginTop: 8, textAlign: 'center' }}>
              It might still be syncing from Strava or Apple Health.
            </TText>
          )}
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      style={{ flex: 1, backgroundColor: c.paper }}
      contentContainerStyle={{ paddingBottom: 36 }}
    >
      {/* Hero map */}
      <View style={{ height: 340, position: 'relative' }}>
        <RouteMap points={realRoute ?? undefined} rawLatLng={realRawLatLng} width={402} height={340} style={dark ? 'dark' : 'light'} accent={c.accent} />
        <LinearGradient
          colors={[`${c.paper}cc`, 'transparent', 'transparent', `${c.paper}f0`]}
          locations={[0, 0.25, 0.65, 1]}
          style={{ position: 'absolute', inset: 0 }}
        />
        <View style={{ position: 'absolute', top: insets.top + 8, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14 }}>
          <Pressable onPress={() => navigation.goBack()} style={{
            width: 38, height: 38, borderRadius: 12, backgroundColor: c.paper,
            borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center'
          }}>
            <Icon.back size={20} color={c.ink} />
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.paper, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }}>
              <Icon.heart size={18} color={c.ink2} />
            </View>
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.paper, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }}>
              <Icon.more size={18} color={c.ink2} />
            </View>
          </View>
        </View>
        <View style={{ position: 'absolute', bottom: 14, left: 20, right: 20 }}>
          <Eyebrow style={{ color: c.accent }}>{run.day.toUpperCase()} · {run.date} · {run.time}</Eyebrow>
          <Pressable onLongPress={handleRename} delayLongPress={350}>
            <TText variant="serif" style={{ fontSize: 30, lineHeight: 32, letterSpacing: -0.6, color: c.ink, marginTop: 4 }}>{run.title}</TText>
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
            <Icon.pin size={12} color={c.ink3} />
            <TText style={{ fontSize: 12, color: c.ink3 }}>{run.place}</TText>
          </View>
        </View>
      </View>

      <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
        <View style={{ flexDirection: 'row', gap: 14, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <View style={{ flex: 1.2 }}>
            <Eyebrow>DISTANCE</Eyebrow>
            <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
              <TText variant="monoMedium" style={{ fontSize: 42, lineHeight: 50, letterSpacing: -1.2, color: c.ink }}>
                {fmtDist(run.distance, units)}
              </TText>
              <TText style={{ fontSize: 13, color: c.ink3, marginLeft: 4 }}>{distUnit(units)}</TText>
            </View>
          </View>
          <View style={{ flex: 0.9 }}>
            <Eyebrow>PACE</Eyebrow>
            <TText variant="monoMedium" style={{ fontSize: 22, color: c.ink }}>{fmtPace(run.pace, units)}</TText>
            <TText style={{ fontSize: 10, color: c.ink3 }}>{paceUnit(units)}</TText>
            {run.gapPace && Math.abs(run.gapPace - run.pace) >= 3 ? (
              <TText variant="mono" style={{ fontSize: 10, color: c.accent, marginTop: 2 }}>
                GAP {fmtPace(run.gapPace, units)}
              </TText>
            ) : null}
          </View>
          <View style={{ flex: 1.1 }}>
            <Eyebrow>TIME</Eyebrow>
            <TText variant="monoMedium" style={{ fontSize: 22, color: c.ink }}>{fmtTime(run.seconds)}</TText>
            <TText style={{ fontSize: 10, color: c.ink3 }}>h:m:s</TText>
          </View>
        </View>

        <View style={{ flexDirection: 'row', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: c.line }}>
          {[
            { l: 'HR',   v: String(run.avgHr),    u: 'avg',  col: c.accent },
            { l: 'Max',  v: String(run.maxHr),    u: 'bpm' },
            { l: 'Elev', v: String(run.elev),     u: 'm' },
            { l: 'Cal',  v: String(run.cal),      u: 'kcal' }
          ].map((s, i) => (
            <View key={i} style={{ flex: 1, borderLeftWidth: i > 0 ? 1 : 0, borderLeftColor: c.line, paddingLeft: i > 0 ? 14 : 0 }}>
              <Eyebrow style={{ color: s.col ?? c.ink3 }}>{s.l}</Eyebrow>
              <TText variant="monoMedium" style={{ fontSize: 18, color: c.ink }}>{s.v}</TText>
              <TText style={{ fontSize: 10, color: c.ink3 }}>{s.u}</TText>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 14, flexWrap: 'wrap' }}>
          {run.weather.w !== '—' && (
            <Chip>
              <Icon.fog size={14} color={c.ink2} />
              <TText variant="mono" style={{ fontSize: 11, color: c.ink2 }}>{run.weather.t}° · {run.weather.w}</TText>
            </Chip>
          )}
          {run.cadence !== undefined && run.cadence > 0 && (
            <Chip>
              <Icon.bolt size={12} color={c.accent} />
              <TText variant="mono" style={{ fontSize: 11, color: c.ink2 }}>{run.cadence} spm</TText>
            </Chip>
          )}
          {run.vo2max !== undefined && (
            <Chip>
              <Icon.heart size={12} color={c.accent} />
              <TText variant="mono" style={{ fontSize: 11, color: c.ink2 }}>VO₂ {run.vo2max}</TText>
            </Chip>
          )}
          {run.power !== undefined && (
            <Chip>
              <Icon.bolt size={12} color={c.ink2} />
              <TText variant="mono" style={{ fontSize: 11, color: c.ink2 }}>{run.power} W</TText>
            </Chip>
          )}
        </View>

        <View style={{ gap: 10, paddingTop: 4 }}>
          <StackedStreamsCard
            speed={speed}
            heartrate={heartrate}
            altitude={altitude}
            durationSec={run.seconds}
            distanceKm={run.distance}
            units={units}
          />
          <TimeInZonesCard heartrate={heartrate} durationSec={run.seconds} />
          <PacingDriftRow halves={halves} legs={legs} units={units} />
          <SplitsCard legs={legs} climb={climb} units={units} fromStreams={!deviceSplits && !!streamSplits} />
          <SimilarRunsCard run={run} activities={activities} units={units} />
        </View>

        <View style={{ paddingTop: 20 }}>
          <Eyebrow style={{ marginBottom: 8 }}>SOURCE</Eyebrow>
          <SourceCard source={run.source} />
          {detail?.relatedDupes && detail.relatedDupes.length > 0 && (
            <SwitchSourceRow
              dupes={detail.relatedDupes}
              onSwitch={async (dupeId) => {
                Alert.alert(
                  'Switch source',
                  'Use the other version as the canonical record for this run? Stamps and stats will recompute from it.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Switch',
                      style: 'destructive',
                      onPress: async () => {
                        const next = await canonicalize(dupeId);
                        if (next) {
                          // The newly-canonical row has a different id, so
                          // re-point the screen at it.
                          navigation.setParams({ id: next.id });
                        }
                      },
                    },
                  ],
                );
              }}
            />
          )}
        </View>

        <View style={{ paddingTop: 20 }}>
          <Button
            kind="accent"
            full
            onPress={() => navigation.navigate('Editor', { id: run.id })}
            icon={<Icon.share size={18} color="#fff" />}
          >
            Create share card
          </Button>
        </View>
      </View>
    </ScrollView>
  );
}

// Source card — reads run.source so a HealthKit-imported run doesn't
// silently masquerade as Strava (previous bug). Falls back to neutral
// "Manual" rendering if source is missing on legacy rows.
function SourceCard({ source }: { source?: 'strava' | 'apple_health' | 'manual' }) {
  const c = useColors();
  const cfg = source === 'strava'
    ? { label: 'Strava', bg: '#fc4c02', Glyph: Icon.strava, fg: '#fff' as const }
    : source === 'apple_health'
      ? { label: 'Apple Health', bg: '#fb466c', Glyph: Icon.heart, fg: '#fff' as const }
      : { label: 'Manual entry', bg: c.paper3, Glyph: Icon.plus, fg: c.ink2 as string };
  return (
    <View style={{
      paddingHorizontal: 12, paddingVertical: 10,
      backgroundColor: c.paper2, borderWidth: 1, borderColor: c.line,
      borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10,
    }}>
      <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: cfg.bg, alignItems: 'center', justifyContent: 'center' }}>
        <cfg.Glyph size={18} color={cfg.fg} />
      </View>
      <View style={{ flex: 1 }}>
        <TText style={{ fontSize: 13, fontWeight: '500', color: c.ink }}>{cfg.label}</TText>
        <TText variant="mono" style={{ fontSize: 11, color: c.ink3 }}>
          {source === 'apple_health' ? 'via HKWorkoutSession' : source === 'strava' ? 'via Strava API' : 'on-device'}
        </TText>
      </View>
      <Eyebrow style={{ color: c.ink3 }}>CANONICAL</Eyebrow>
    </View>
  );
}

// SwitchSourceRow — surfaces the other-source dupe of this run and offers
// to promote it (PRD §6.8). Quiet ledger-style row, single tap; the parent
// confirms via Alert before flipping. We rarely render more than one dupe
// row in practice (two sources today), but loop so this generalises if
// Health Connect lands.
function SwitchSourceRow({
  dupes,
  onSwitch,
}: {
  dupes: { id: string; source: string; startedAt: string }[];
  onSwitch: (dupeId: string) => void;
}) {
  const c = useColors();
  return (
    <View style={{ marginTop: 10 }}>
      {dupes.map((d, i) => {
        const label = d.source === 'strava'
          ? 'Strava'
          : d.source === 'apple_health'
            ? 'Apple Health'
            : d.source;
        return (
          <Pressable
            key={d.id}
            onPress={() => onSwitch(d.id)}
            accessibilityLabel={`Switch canonical source to ${label}`}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 10,
              backgroundColor: c.paper2,
              borderWidth: 1,
              borderColor: c.line,
              marginTop: i === 0 ? 0 : 6,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
            <View style={{ flex: 1 }}>
              <TText style={{ fontSize: 12, color: c.ink }}>
                Also imported from <TText style={{ fontWeight: '600', color: c.ink }}>{label}</TText>
              </TText>
              <TText variant="mono" style={{ fontSize: 10, color: c.ink3, marginTop: 2 }}>
                TAP TO USE THAT VERSION
              </TText>
            </View>
            <TText variant="mono" style={{ fontSize: 11, color: c.accent }}>SWITCH →</TText>
          </Pressable>
        );
      })}
    </View>
  );
}
