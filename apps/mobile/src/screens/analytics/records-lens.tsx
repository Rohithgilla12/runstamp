import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Activity } from '../../data/models';
import { distUnit, fmtDistShort, fmtTime } from '../../lib/format';
import { biggestMonth } from '../../analytics/volume';
import { parseLocalDate } from '../../analytics/week';
import { availableDistances, cityCode, cityRecords, effortsAt, PR_DISTANCES, runningBest, type CityRecord } from '../../analytics/prProgression';
import { Card, SectionHeader } from '../../design/atoms';
import { PrProgressionCard } from '../../design/charts/PrProgressionCard';
import { useColors } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import { useAppState } from '../../state/AppState';
import { useBestEfforts } from '../../state/useBestEfforts';
import { useBestEffortHistory } from '../../state/useBestEffortHistory';
import type { BestEffortHistoryEntry } from '../../services/bestEfforts';
import { BestEffortRow } from './best-effort-row';
import { formatRowDate, MONTH_NAMES } from './period';

const DEFAULT_DISTANCE_M = 10000;

export function RecordsLens({ activities, today }: { activities: Activity[]; today: Date }) {
  const { efforts } = useBestEfforts();
  const history = useBestEffortHistory();
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
      {history.status === 'ready' ? (
        <Progression efforts={history.efforts} today={today} />
      ) : history.status === 'unavailable' ? (
        <QuietLine />
      ) : null}
      <RecordTiles activities={activities} today={today} />
      {efforts.length > 0 && (
        <>
          <SectionHeader title="Personal bests" />
          <View style={{ gap: 6 }}>
            {efforts.map((e) => <BestEffortRow key={e.label} effort={e} />)}
          </View>
        </>
      )}
    </View>
  );
}

function QuietLine() {
  const c = useColors();
  return (
    <TText style={{ fontSize: 12, lineHeight: 17, color: c.ink3 }}>
      PR progression and records by city appear once your effort history syncs.
    </TText>
  );
}

function Progression({ efforts, today }: { efforts: BestEffortHistoryEntry[]; today: Date }) {
  const distances = useMemo(() => availableDistances(efforts), [efforts]);
  const [picked, setPicked] = useState<number | null>(null);
  const distanceM = picked !== null && distances.includes(picked)
    ? picked
    : distances.includes(DEFAULT_DISTANCE_M) ? DEFAULT_DISTANCE_M : distances[0];
  const label = PR_DISTANCES.find((d) => d.distanceM === distanceM)?.label ?? '';
  const atDistance = useMemo(() => effortsAt(efforts, distanceM), [efforts, distanceM]);
  const prs = useMemo(() => runningBest(efforts, distanceM), [efforts, distanceM]);
  const cities = useMemo(() => cityRecords(efforts, distanceM), [efforts, distanceM]);

  return (
    <>
      <DistanceChips distances={distances} selected={distanceM} onSelect={setPicked} />
      <View style={{ marginTop: 10 }}>
        <PrProgressionCard label={label} efforts={atDistance} prs={prs} now={today} />
      </View>
      {cities.length > 0 && <CityCard label={label} cities={cities} />}
    </>
  );
}

function DistanceChips({ distances, selected, onSelect }: { distances: number[]; selected: number; onSelect: (m: number) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {PR_DISTANCES.filter((d) => distances.includes(d.distanceM)).map((d) => {
        const on = d.distanceM === selected;
        return (
          <Pressable
            key={d.distanceM}
            onPress={() => onSelect(d.distanceM)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`${d.label} records`}
            accessibilityState={{ selected: on }}
            style={{
              minHeight: 34, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999,
              borderWidth: 1, borderColor: on ? c.ink : c.line, backgroundColor: on ? c.ink : c.paper,
            }}
          >
            <TText variant="mono" style={{ fontSize: 11, color: on ? c.paper : c.ink2 }}>{d.label}</TText>
          </Pressable>
        );
      })}
    </View>
  );
}

function CityCard({ label, cities }: { label: string; cities: CityRecord[] }) {
  const c = useColors();
  return (
    <Card style={{ backgroundColor: c.paper2, marginTop: 12, paddingVertical: 12 }}>
      <TText variant="serifItalic" style={{ fontSize: 19, lineHeight: 22, color: c.ink, marginBottom: 4 }}>{label} by city</TText>
      {cities.map((r, i) => {
        const d = new Date(r.achievedAt);
        return (
          <View
            key={`${r.city}|${r.country}`}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8,
              borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.line,
            }}
          >
            <Postmark code={cityCode(r.city)} />
            <View style={{ flex: 1 }}>
              <TText style={{ fontSize: 13, fontWeight: '500', color: c.ink }} numberOfLines={1}>{r.city}</TText>
              <TText style={{ fontSize: 10.5, color: c.ink3, marginTop: 1 }}>
                <TText variant="mono" style={{ fontSize: 10.5, color: c.ink3 }}>{r.efforts}</TText> {r.efforts === 1 ? 'run' : 'runs'} · best in{' '}
                <TText variant="mono" style={{ fontSize: 10.5, color: c.ink3 }}>{MONTH_NAMES[d.getMonth()]} {d.getFullYear()}</TText>
              </TText>
            </View>
            <TText variant="monoMedium" style={{ fontSize: 14, color: c.ink, letterSpacing: -0.3 }}>{fmtTime(r.timeSeconds)}</TText>
          </View>
        );
      })}
    </Card>
  );
}

function Postmark({ code }: { code: string }) {
  const c = useColors();
  return (
    <View
      style={{
        width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: c.ink2,
        alignItems: 'center', justifyContent: 'center', opacity: 0.85, transform: [{ rotate: '-12deg' }],
      }}
    >
      <TText variant="monoMedium" style={{ fontSize: 9, letterSpacing: 0.4, color: c.ink2 }}>{code}</TText>
    </View>
  );
}

function RecordTiles({ activities, today }: { activities: Activity[]; today: Date }) {
  const { units } = useAppState();
  const longest = useMemo(() => activities.reduce<Activity | null>((best, a) => (!best || a.distance > best.distance ? a : best), null), [activities]);
  const month = useMemo(() => biggestMonth(activities), [activities]);
  if (!longest) return null;
  const longestDate = parseLocalDate(longest.date);
  const unit = distUnit(units);
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
      <RecordTile label="LONGEST RUN" value={fmtDistShort(longest.distance, units)} unit={unit} caption={formatRowDate(longestDate, { withYear: longestDate.getFullYear() !== today.getFullYear() })} />
      {month && <RecordTile label="BIGGEST MONTH" value={fmtDistShort(month.km, units)} unit={unit} caption={month.label} />}
    </View>
  );
}

function RecordTile({ label, value, unit, caption }: { label: string; value: string; unit: string; caption: string }) {
  const c = useColors();
  return (
    <Card style={{ flex: 1, backgroundColor: c.paper2, paddingVertical: 12 }}>
      <Eyebrow>{label}</Eyebrow>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3, marginTop: 6 }}>
        <TText variant="monoMedium" style={{ fontSize: 20, letterSpacing: -0.6, color: c.ink }}>{value}</TText>
        <TText style={{ fontSize: 11, color: c.ink3 }}>{unit}</TText>
      </View>
      <TText style={{ fontSize: 10.5, color: c.ink2, marginTop: 3 }}>{caption}</TText>
    </Card>
  );
}
