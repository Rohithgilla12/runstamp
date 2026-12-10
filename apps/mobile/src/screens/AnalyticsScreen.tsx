import React, { useCallback, useReducer, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { DEFAULT_HR_MAX, DEFAULT_HR_RESTING } from '../analytics/hrZones';
import { useColors } from '../design/theme';
import { Eyebrow, TText } from '../design/typography';
import { useActivities } from '../state/useActivities';
import { useFullRefresh } from '../state/useFullRefresh';
import { useAccount } from '../state/useAccount';
import { useToday } from '../state/useToday';
import type { TabProps } from '../nav/types';
import { DEFAULT_FILTERS, type Filters } from './analytics/filters';
import { EmptyState } from './analytics/empty-state';
import { FitnessLens } from './analytics/fitness-lens';
import { RecordsLens } from './analytics/records-lens';
import { VolumeLens } from './analytics/volume-lens';
import { initialVolumePeriod, volumeReducer } from './analytics/period';

type Lens = 'volume' | 'fitness' | 'records';

const LENSES: readonly { id: Lens; label: string }[] = [
  { id: 'volume', label: 'Volume' },
  { id: 'fitness', label: 'Fitness' },
  { id: 'records', label: 'Records' },
];

export function AnalyticsScreen(_props: TabProps<'Stats'>) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const today = useToday();
  const [lens, setLens] = useState<Lens>('volume');
  // Volume state lives here so the chosen period survives a trip to another lens.
  const [period, dispatch] = useReducer(volumeReducer, today, initialVolumePeriod);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const { activities, loading } = useActivities();
  const fullRefresh = useFullRefresh();
  const { me } = useAccount();
  const nav = useNavigation();
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try { await fullRefresh(); } finally { setRefreshing(false); }
  }, [fullRefresh]);
  const hrMax = me?.hrMax ?? DEFAULT_HR_MAX;
  const hrResting = me?.hrResting ?? DEFAULT_HR_RESTING;
  const onTapProfile = useCallback(() => nav.navigate('Profile' as never), [nav]);

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      removeClippedSubviews
      style={{ flex: 1, backgroundColor: c.paper }}
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 24 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={c.ink2} />}
    >
      <View style={{ paddingHorizontal: 20, paddingTop: 14 }}>
        <Eyebrow>STATISTICS</Eyebrow>
        {/* One string with a nested italic span; three siblings wrapped mid-phrase under dynamic type. */}
        <TText variant="serif" style={{ fontSize: 30, lineHeight: 32, letterSpacing: -0.6, marginTop: 2 }}>
          The <TText variant="serifItalic" style={{ fontSize: 30, lineHeight: 32, letterSpacing: -0.6 }}>bigger</TText> picture.
        </TText>
      </View>

      <View
        accessibilityRole="tablist"
        style={{ marginHorizontal: 14, marginTop: 16, flexDirection: 'row', backgroundColor: c.paper2, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: c.line }}
      >
        {LENSES.map(({ id, label }) => (
          <Pressable
            key={id}
            onPress={() => setLens(id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: lens === id }}
            style={{ flex: 1, minHeight: 44, justifyContent: 'center', borderRadius: 9, backgroundColor: lens === id ? c.ink : 'transparent', alignItems: 'center' }}
          >
            <TText style={{ fontSize: 13, fontWeight: '500', color: lens === id ? c.paper : c.ink2 }}>{label}</TText>
          </Pressable>
        ))}
      </View>

      {activities.length === 0 ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 18 }}>
          <EmptyState loading={loading} />
        </View>
      ) : lens === 'volume' ? (
        <VolumeLens activities={activities} period={period} dispatch={dispatch} filters={filters} onFiltersChange={setFilters} today={today} />
      ) : lens === 'fitness' ? (
        <FitnessLens
          activities={activities}
          today={today}
          hrMax={hrMax}
          hrResting={hrResting}
          birthYear={me?.birthYear}
          needsHrProfile={!me?.hrMax && !me?.hrResting}
          onTapProfile={onTapProfile}
        />
      ) : (
        <RecordsLens activities={activities} today={today} />
      )}
    </ScrollView>
  );
}
