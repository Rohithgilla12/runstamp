import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Dimensions, Modal, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Activity } from '../data/models';
import { distUnit, fmtDist, fmtTime } from '../lib/format';
import type { RootStackParamList } from '../nav/types';
import { useAppState } from '../state/AppState';
import { useActivities } from '../state/useActivities';
import { useFullRefresh } from '../state/useFullRefresh';
import { useAuth } from '../state/AuthContext';
import { backfillPlaces } from '../services/places';
import { useColors } from '../design/theme';
import { Eyebrow, TText } from '../design/typography';
import { Card, SectionHeader } from '../design/atoms';
import { Icon } from '../design/Icon';
import { WorldMap, type MapCity } from '../design/WorldMap';
import { STRAVA_ENABLED } from '../config/features';
import { countContinents } from '../design/worldGeometry';
import { PlacesShareModal } from './PlacesShareModal';
import type { TabProps } from '../nav/types';
import { useCityCoverage } from '../state/useCityCoverage';
import { CityCoverageMap } from '../design/CityCoverageMap';
import { getCityCoverage, type CityCoverage } from '../services/coverage';
import { CoverageStreetMap } from '../design/CoverageStreetMap';

interface ComputedPlace {
  city: string;
  country: string;
  runs: number;
  km: number;
  first: string;
  lat?: number;
  lon?: number;
}

export function PlacesScreen(_props: TabProps<'Places'>) {
  const c = useColors();
  const { units } = useAppState();
  const insets = useSafeAreaInsets();
  const { activities, loading, refresh } = useActivities();
  const fullRefresh = useFullRefresh();
  const [refreshing, setRefreshing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [activeCity, setActiveCity] = useState<MapCity | null>(null);
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  // 'all' = lifetime, year number = constrained to that year.
  const [scope, setScope] = useState<'all' | number>('all');
  const currentYear = new Date().getFullYear();
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try { await fullRefresh(); } finally { setRefreshing(false); }
  }, [fullRefresh]);

  const scopedActivities = useMemo(() => {
    if (scope === 'all') return activities;
    const prefix = `${scope}-`;
    return activities.filter((a) => a.date.startsWith(prefix));
  }, [activities, scope]);

  const places = useMemo(() => aggregatePlaces(scopedActivities), [scopedActivities]);
  const cities = places.length;
  const countries = new Set(places.map((p) => p.country).filter(Boolean)).size;
  const continents = useMemo(
    () => countContinents(places.map((p) => p.country).filter(Boolean) as string[]),
    [places],
  );
  const totalKm = places.reduce((a, p) => a + p.km, 0);
  const ungeocoded = useMemo(
    () => activities.filter((a) => typeof a.startLat === 'number' && !a.city?.trim()).length,
    [activities],
  );
  // Years a user has activities in — at most 6 most recent for the picker.
  const availableYears = useMemo(() => {
    const ys = new Set<number>();
    for (const a of activities) {
      const y = Number(a.date.slice(0, 4));
      if (y >= 1900 && y <= 9999) ys.add(y);
    }
    return [...ys].sort((a, b) => b - a).slice(0, 6);
  }, [activities]);
  const screenW = Dimensions.get('window').width;
  const mapW = screenW - 28;
  const mapCities: MapCity[] = useMemo(
    () => places.map((p) => ({ city: p.city, country: p.country, runs: p.runs, km: p.km, first: p.first, lat: p.lat, lon: p.lon })),
    [places],
  );

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      style={{ flex: 1, backgroundColor: c.paper }}
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 24 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={c.ink2} />}
    >
      <View style={{ paddingHorizontal: 20, paddingTop: 14 }}>
        <Eyebrow>PLACES</Eyebrow>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', marginTop: 4 }}>
          <TText variant="serif" style={{ fontSize: 26, lineHeight: 28, letterSpacing: -0.6 }}>Every city, </TText>
          <TText variant="serifItalic" style={{ fontSize: 26, lineHeight: 28, letterSpacing: -0.6 }}>everywhere</TText>
          <TText variant="serif" style={{ fontSize: 26, lineHeight: 28, letterSpacing: -0.6 }}>.</TText>
        </View>
      </View>

      {availableYears.length > 1 && (
        <View style={{ paddingTop: 14 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 14, gap: 6 }}
          >
            <ScopePill label="Lifetime" active={scope === 'all'} onPress={() => setScope('all')} />
            {availableYears.map((y) => (
              <ScopePill
                key={y}
                label={String(y)}
                active={scope === y}
                onPress={() => setScope(y)}
              />
            ))}
          </ScrollView>
        </View>
      )}

      {places.length === 0 ? (
        <EmptyPlaces loading={loading} hasActivities={activities.length > 0} onAfterBackfill={refresh} />
      ) : (
        <>
          <View style={{ paddingHorizontal: 14, paddingTop: 18 }}>
            <Card padded={false} style={{ overflow: 'hidden', padding: 0 }}>
              <WorldMap cities={mapCities} width={mapW - 2} onCityPress={setActiveCity} />
              <View style={{ padding: 14, gap: 10 }}>
                <View style={{ flexDirection: 'row', gap: 14 }}>
                  <View style={{ flex: 1 }}>
                    <Eyebrow style={{ color: c.ink3 }}>STAMPS</Eyebrow>
                    <TText variant="monoMedium" style={{ fontSize: 28, lineHeight: 34, letterSpacing: -0.8, color: c.ink }}>{cities}</TText>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Eyebrow style={{ color: c.ink3 }}>COUNTRIES</Eyebrow>
                    <TText variant="monoMedium" style={{ fontSize: 28, lineHeight: 34, letterSpacing: -0.8, color: c.ink }}>{countries}</TText>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Eyebrow style={{ color: c.ink3 }}>CONTINENTS</Eyebrow>
                    <TText variant="monoMedium" style={{ fontSize: 28, lineHeight: 34, letterSpacing: -0.8, color: c.ink }}>{continents}</TText>
                  </View>
                </View>
                <Pressable
                  onPress={() => setSharing(true)}
                  style={({ pressed }) => ({
                    marginTop: 4, paddingVertical: 12, borderRadius: 12,
                    backgroundColor: c.ink, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8,
                    opacity: pressed ? 0.85 : 1,
                  })}
                >
                  <Icon.share size={14} color={c.paper} />
                  <TText style={{ fontSize: 13, color: c.paper, fontWeight: '500' }}>
                    Share My {new Date().getFullYear()} Runstamps
                  </TText>
                </Pressable>
              </View>
            </Card>
          </View>

          {ungeocoded > 0 && (
            <View style={{ paddingHorizontal: 14, marginTop: 16 }}>
              <BackfillBanner count={ungeocoded} onAfterBackfill={refresh} />
            </View>
          )}

          <SectionHeader title="By distance" />
          <View style={{ paddingHorizontal: 14 }}>
            <Card padded={false}>
              {[...places].sort((a, b) => b.km - a.km).map((p, i) => (
                <PlaceRow
                  key={`${p.city}-${p.country}`}
                  place={p}
                  index={i + 1}
                  hasBorder={i > 0}
                  onPress={() => setActiveCity({ city: p.city, country: p.country, runs: p.runs, km: p.km, first: p.first, lat: p.lat, lon: p.lon })}
                />
              ))}
            </Card>
          </View>
        </>
      )}
      <PlacesShareModal
        visible={sharing}
        cities={mapCities}
        stats={{ cities, countries, continents, totalKm }}
        onClose={() => setSharing(false)}
      />
      <CityDetailSheet
        city={activeCity}
        activities={activities}
        onClose={() => setActiveCity(null)}
        onOpenActivity={(id) => {
          setActiveCity(null);
          nav.navigate('Activity', { id });
        }}
      />
    </ScrollView>
  );
}

function ScopePill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14,
        backgroundColor: active ? c.ink : c.paper2,
        borderWidth: 1, borderColor: active ? c.ink : c.line,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <TText style={{ fontSize: 13, fontWeight: '500', color: active ? c.paper : c.ink }}>{label}</TText>
    </Pressable>
  );
}

function aggregatePlaces(activities: Activity[]): ComputedPlace[] {
  const map = new Map<string, ComputedPlace & { latSum: number; lonSum: number; coordCount: number }>();
  for (const a of activities) {
    const city = a.city?.trim();
    const country = a.country?.trim();
    if (!city) continue;
    const key = `${city}|${country ?? ''}`;
    const hasCoords = typeof a.startLat === 'number' && typeof a.startLon === 'number';
    const existing = map.get(key);
    if (existing) {
      existing.runs += 1;
      existing.km += a.distance;
      if (a.date < existing.first) existing.first = a.date;
      if (hasCoords) {
        existing.latSum += a.startLat!;
        existing.lonSum += a.startLon!;
        existing.coordCount += 1;
      }
    } else {
      map.set(key, {
        city,
        country: country ?? '',
        runs: 1,
        km: a.distance,
        first: a.date,
        latSum: hasCoords ? a.startLat! : 0,
        lonSum: hasCoords ? a.startLon! : 0,
        coordCount: hasCoords ? 1 : 0,
      });
    }
  }
  return [...map.values()].map((p) => ({
    city: p.city,
    country: p.country,
    runs: p.runs,
    km: p.km,
    first: p.first,
    lat: p.coordCount > 0 ? p.latSum / p.coordCount : undefined,
    lon: p.coordCount > 0 ? p.lonSum / p.coordCount : undefined,
  }));
}

function EmptyPlaces({
  loading,
  hasActivities,
  onAfterBackfill,
}: {
  loading: boolean;
  hasActivities: boolean;
  onAfterBackfill: () => Promise<void>;
}) {
  const c = useColors();
  const { getIdToken } = useAuth();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const runBackfill = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const idToken = await getIdToken();
      const res = await backfillPlaces(idToken);
      const awarded = (res.awardedStamps ?? []).length;
      const parts = [`Geocoded ${res.updated} runs`];
      if (awarded > 0) parts.push(`+${awarded} stamps`);
      setStatus(parts.join(' · '));
      await onAfterBackfill();
    } catch (e) {
      setStatus(`Failed: ${e instanceof Error ? e.message : 'unknown'}`);
    } finally {
      setBusy(false);
    }
  }, [busy, getIdToken, onAfterBackfill]);

  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 32 }}>
      <Card style={{ backgroundColor: c.paper2, padding: 24 }}>
        <Eyebrow style={{ color: c.ink3 }}>
          {loading ? 'LOADING…' : hasActivities ? 'NEEDS GEOCODING' : 'EMPTY PASSPORT'}
        </Eyebrow>
        {!hasActivities ? (
          <TText style={{ fontSize: 14, color: c.ink2, marginTop: 12, lineHeight: 20 }}>
            No runs yet — connect {STRAVA_ENABLED ? 'Strava or Apple Health' : 'Apple Health'} to start filling your passport.
          </TText>
        ) : (
          <>
            <TText style={{ fontSize: 14, color: c.ink2, marginTop: 12, lineHeight: 20 }}>
              Your runs are in, but they don’t have city names yet. Tap to look up
              each start point — Nominatim is rate-limited so we do up to 50 at a time.
            </TText>
            <Pressable
              onPress={runBackfill}
              disabled={busy}
              style={({ pressed }) => [{
                marginTop: 14, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12,
                backgroundColor: c.ink, alignSelf: 'flex-start',
                flexDirection: 'row', alignItems: 'center', gap: 8,
                opacity: pressed || busy ? 0.7 : 1,
              }]}
            >
              <Icon.pin size={14} color={c.paper} />
              <TText style={{ color: c.paper, fontSize: 13, fontWeight: '500' }}>
                {busy ? 'Looking up…' : 'Geocode my runs'}
              </TText>
            </Pressable>
            {status && (
              <TText style={{ fontSize: 11, color: c.ink3, marginTop: 8 }}>{status}</TText>
            )}
          </>
        )}
      </Card>
    </View>
  );
}

function BackfillBanner({
  count,
  onAfterBackfill,
}: {
  count: number;
  onAfterBackfill: () => Promise<void>;
}) {
  const c = useColors();
  const { getIdToken } = useAuth();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const runBackfill = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const idToken = await getIdToken();
      const res = await backfillPlaces(idToken);
      const awarded = (res.awardedStamps ?? []).length;
      const parts = [`Geocoded ${res.updated} runs`];
      if (awarded > 0) parts.push(`+${awarded} stamps`);
      setStatus(parts.join(' · '));
      await onAfterBackfill();
    } catch (e) {
      setStatus(`Failed: ${e instanceof Error ? e.message : 'unknown'}`);
    } finally {
      setBusy(false);
    }
  }, [busy, getIdToken, onAfterBackfill]);

  return (
    <Card style={{ backgroundColor: c.paper2, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <TText style={{ fontSize: 13, color: c.ink2, lineHeight: 18 }}>
          {count} {count === 1 ? 'run' : 'runs'} without a city — tap to look up (up to 50 per tap).
        </TText>
        {status && (
          <TText style={{ fontSize: 11, color: c.ink3, marginTop: 4 }}>{status}</TText>
        )}
      </View>
      <Pressable
        onPress={runBackfill}
        disabled={busy}
        style={({ pressed }) => [{
          paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10,
          backgroundColor: c.ink, flexDirection: 'row', alignItems: 'center', gap: 6,
          opacity: pressed || busy ? 0.7 : 1,
        }]}
      >
        <Icon.pin size={12} color={c.paper} />
        <TText style={{ color: c.paper, fontSize: 12, fontWeight: '500' }}>
          {busy ? '…' : 'Look up'}
        </TText>
      </Pressable>
    </Card>
  );
}

function PlaceRow({
  place,
  index,
  hasBorder,
  onPress,
}: {
  place: ComputedPlace;
  index: number;
  hasBorder: boolean;
  onPress?: () => void;
}) {
  const c = useColors();
  const { units } = useAppState();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 12,
        paddingHorizontal: 16, paddingVertical: 14,
        borderTopWidth: hasBorder ? 1 : 0, borderTopColor: c.line2,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <TText variant="mono" style={{ fontSize: 11, color: c.ink3, width: 18 }}>{String(index).padStart(2, '0')}</TText>
      <View style={{ flex: 1 }}>
        <TText style={{ fontSize: 15, fontWeight: '500', color: c.ink }}>{place.city}</TText>
        <TText style={{ fontSize: 11, color: c.ink3 }}>{place.country || '—'} · since {place.first.slice(0, 7)}</TText>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
          <TText variant="monoMedium" style={{ fontSize: 14, color: c.ink }}>{Math.round(place.km).toLocaleString()}</TText>
          <TText style={{ fontSize: 10, color: c.ink3, marginLeft: 2 }}>{distUnit(units)}</TText>
        </View>
        <TText variant="mono" style={{ fontSize: 10, color: c.ink3 }}>{place.runs} {place.runs === 1 ? 'run' : 'runs'}</TText>
      </View>
    </Pressable>
  );
}

// Bottom-sheet detail for a single city. Triggered by tapping a map pin or
// a row in the "by distance" list. Shows the place tally + last 5 runs in
// that city; tapping a run navigates to the Activity screen.
function CityDetailSheet({
  city,
  activities,
  onClose,
  onOpenActivity,
}: {
  city: MapCity | null;
  activities: Activity[];
  onClose: () => void;
  onOpenActivity: (id: string) => void;
}) {
  const c = useColors();
  const { units } = useAppState();
  const { getIdToken } = useAuth();
  const insets = useSafeAreaInsets();
  const screenW = Dimensions.get('window').width;

  const [streetCov, setStreetCov] = useState<CityCoverage | null>(null);
  const [streetLoading, setStreetLoading] = useState(false);

  useEffect(() => {
    if (!city) {
      setStreetCov(null);
      setStreetLoading(false);
      return;
    }
    let cancelled = false;
    setStreetCov(null);
    setStreetLoading(true);
    (async () => {
      try {
        const idToken = await getIdToken();
        const cov = await getCityCoverage(city.city, idToken);
        if (!cancelled) setStreetCov(cov);
      } catch {
        if (!cancelled) setStreetCov(null);
      } finally {
        if (!cancelled) setStreetLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [city, getIdToken]);

  const cityRuns = useMemo<Activity[] | null>(() => {
    if (!city) return null;
    const filtered = activities.filter(
      (a) => a.city?.trim() === city.city.trim() && (a.country?.trim() ?? '') === (city.country?.trim() ?? ''),
    );
    return filtered.length > 0 ? filtered : null;
  }, [city, activities]);

  const refLat = useMemo(() => {
    if (city?.lat != null) return city.lat;
    if (!cityRuns || cityRuns.length === 0) return 0;
    const lats = cityRuns.map((a) => a.startLat).filter((v): v is number => typeof v === 'number');
    if (lats.length === 0) return 0;
    return lats.reduce((s, v) => s + v, 0) / lats.length;
  }, [city, cityRuns]);

  const coverage = useCityCoverage(cityRuns, refLat);

  const runs = useMemo(() => {
    if (!city) return [];
    return activities
      .filter((a) => a.city?.trim() === city.city.trim())
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 5);
  }, [city, activities]);

  if (!city) return null;

  const mapWidth = screenW - 40;

  return (
    <Modal visible={!!city} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(14,13,11,0.65)' }}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={{
            position: 'absolute', bottom: 0, left: 0, right: 0,
            backgroundColor: c.paper,
            borderTopLeftRadius: 24, borderTopRightRadius: 24,
            paddingTop: 14,
            paddingBottom: Math.max(insets.bottom, 16) + 4,
            paddingHorizontal: 20,
          }}
        >
          <View style={{ alignItems: 'center', marginBottom: 14 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: c.line }} />
          </View>

          <Eyebrow style={{ color: c.ink3 }}>{city.country || 'PLACE'}</Eyebrow>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', marginTop: 2 }}>
            <TText variant="serif" style={{ fontSize: 28, lineHeight: 32, letterSpacing: -0.4, color: c.ink }}>{city.city}</TText>
          </View>

          <View style={{ flexDirection: 'row', gap: 14, marginTop: 18 }}>
            <View style={{ flex: 1 }}>
              <Eyebrow style={{ color: c.ink3, fontSize: 10 }}>RUNS</Eyebrow>
              <TText variant="monoMedium" style={{ fontSize: 24, lineHeight: 28, color: c.ink, letterSpacing: -0.6, marginTop: 2 }}>
                {city.runs}
              </TText>
            </View>
            <View style={{ flex: 1 }}>
              <Eyebrow style={{ color: c.ink3, fontSize: 10 }}>DISTANCE</Eyebrow>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 2 }}>
                <TText variant="monoMedium" style={{ fontSize: 24, lineHeight: 28, color: c.ink, letterSpacing: -0.6 }}>
                  {Math.round(city.km).toLocaleString()}
                </TText>
                <TText style={{ fontSize: 11, color: c.ink3, marginLeft: 3 }}>{distUnit(units)}</TText>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Eyebrow style={{ color: c.ink3, fontSize: 10 }}>SINCE</Eyebrow>
              <TText variant="mono" style={{ fontSize: 14, color: c.ink, marginTop: 6 }}>
                {city.first.slice(0, 7)}
              </TText>
            </View>
          </View>

          {runs.length > 0 && (
            <View style={{ marginTop: 22 }}>
              <Eyebrow style={{ color: c.ink3, fontSize: 10 }}>RECENT</Eyebrow>
              <View style={{ marginTop: 4 }}>
                {runs.map((a, idx) => (
                  <Pressable
                    key={a.id}
                    onPress={() => onOpenActivity(a.id)}
                    accessibilityLabel={`Open ${a.title}`}
                    style={({ pressed }) => ({
                      paddingVertical: 12,
                      borderTopWidth: idx === 0 ? 0 : 1,
                      borderTopColor: c.line2,
                      flexDirection: 'row', alignItems: 'baseline', gap: 12,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <View style={{ flex: 1 }}>
                      <TText style={{ fontSize: 14, color: c.ink }} numberOfLines={1}>{a.title}</TText>
                      <TText variant="mono" style={{ fontSize: 10, color: c.ink3, marginTop: 2 }}>
                        {(a.day ?? '').toUpperCase()} · {a.date.slice(0, 10)}
                      </TText>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <TText variant="monoMedium" style={{ fontSize: 14, color: c.ink }}>{fmtDist(a.distance, units)}</TText>
                      <TText variant="mono" style={{ fontSize: 10, color: c.ink3 }}>{fmtTime(a.seconds)}</TText>
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          <View style={{ marginTop: 22 }}>
            <Eyebrow style={{ color: c.ink3, fontSize: 10 }}>EXPLORED AREA</Eyebrow>
            <View style={{ marginTop: 8 }}>
              {streetCov && streetCov.covered.length > 0 ? (
                <View style={{ gap: 6 }}>
                  <CoverageStreetMap
                    covered={streetCov.covered}
                    uncovered={streetCov.uncovered}
                    width={mapWidth}
                    height={220}
                  />
                  <TText variant="monoMedium" style={{ fontSize: 13, color: c.ink }}>
                    {Math.round(streetCov.pct * 100)}% of your streets
                  </TText>
                  <TText variant="mono" style={{ fontSize: 11, color: c.ink3 }}>
                    {streetCov.uniqueStreets} streets · {streetCov.coveredKm.toFixed(1)} km
                  </TText>
                </View>
              ) : streetLoading ? (
                <TText variant="mono" style={{ fontSize: 11, color: c.ink3 }}>
                  Mapping your streets…
                </TText>
              ) : coverage.loading && coverage.bbox == null ? (
                <TText variant="mono" style={{ fontSize: 11, color: c.ink3 }}>
                  Mapping your runs… {Math.round(coverage.progress * 100)}%
                </TText>
              ) : coverage.bbox != null ? (
                <View style={{ gap: 6 }}>
                  <CityCoverageMap
                    bbox={coverage.bbox}
                    cells={coverage.cells}
                    spec={{ cellMeters: 100, refLat }}
                    width={mapWidth}
                    height={220}
                  />
                  <TText variant="mono" style={{ fontSize: 11, color: c.ink3 }}>
                    {coverage.stats.cellCount} cells · ~{coverage.stats.areaKm2.toFixed(2)} km²
                    {coverage.capped ? '  ·  showing latest 80 runs' : ''}
                  </TText>
                </View>
              ) : (
                <TText variant="mono" style={{ fontSize: 11, color: c.ink3 }}>
                  No GPS routes to map yet.
                </TText>
              )}
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
