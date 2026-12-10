import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, View } from 'react-native';
import * as MediaLibrary from 'expo-media-library';
import { captureRef } from 'react-native-view-shot';
import type { Activity } from '../../data/models';
import { distUnit, fmtDist, fmtDistShort, fmtTime } from '../../lib/format';
import { delta, filterByPeriod } from '../../analytics/compare';
import { sortByDateAsc } from '../../analytics/sortByDate';
import { buildHeatmap } from '../../analytics/heatmap';
import { computeStreaks } from '../../analytics/streaks';
import { distanceHistogram } from '../../analytics/histogram';
import { classifyAvgHr } from '../../analytics/hrZones';
import { dailyKmForWeek, lastCompletedWeekEnd, parseLocalDate } from '../../analytics/week';
import { longRunShare, rampPct, volumeWindow, weeklyVolume } from '../../analytics/volume';
import { punchCard } from '../../analytics/punchcard';
import { monthlyCumulative } from '../../analytics/cumulative';
import { totalVerticalM, everests, comparison } from '../../analytics/climbing';
import { Card, SectionHeader } from '../../design/atoms';
import { HeatmapCalendar } from '../../design/charts/HeatmapCalendar';
import { ShareableChartCard } from '../../design/ShareableChartCard';
import { MonthlyBars } from '../../design/charts/MonthlyBars';
import { DistanceHistogram } from '../../design/charts/DistanceHistogram';
import { ClimbingCard } from '../../design/charts/ClimbingCard';
import { DailyBars } from '../../design/charts/DailyBars';
import { CumulativeChart } from '../../design/charts/CumulativeChart';
import { MonthCalendarDots } from '../../design/charts/MonthCalendarDots';
import { WeeklyBars } from '../../design/charts/WeeklyBars';
import { WeeklyVolumeCard } from '../../design/charts/WeeklyVolumeCard';
import { PunchCardCard } from '../../design/charts/PunchCardCard';
import { PERIOD_SHARE_HEIGHT, PERIOD_SHARE_WIDTH, PeriodShareCard, type PeriodSummary } from '../../design/PeriodShareCard';
import { CHART_SHARE_FRAME_HEIGHT, CHART_SHARE_FRAME_WIDTH, ChartShareFrame } from '../../design/ChartShareFrame';
import { VideoExportModal } from '../share/VideoExportModal';
import { shareExportedVideo } from '../../services/videoExport';
import { Icon } from '../../design/Icon';
import { useColors } from '../../design/theme';
import { Eyebrow, TText } from '../../design/typography';
import { useAppState } from '../../state/AppState';
import { NoneInScope, Row, StatTile, StepperButton } from './atoms';
import { AnalyticsFilters, DEFAULT_FILTERS, filtersAreActive, type Filters } from './filters';
import {
  aggregate,
  canCompare,
  filterByScope,
  isCurrentPeriod,
  labelPeriod,
  labelVolumePeriod,
  MONTH_NAMES,
  type Aggregate,
  type Scope,
  type VolumeAction,
  type VolumePeriod,
  weeklyWindow,
} from './period';

// Render the export at 3x logical so captureRef downsamples to a crisp 1080-wide MP4.
const EXPORT_SCALE = 3;
const SCOPES: readonly { id: Scope; label: string }[] = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'all', label: 'All-time' },
];

function weeklyKmForMonth(kmByDate: Record<string, number>, year: number, month: number): number[] {
  const daysInMonth = new Date(year, month, 0).getDate();
  const weeks: number[] = [];
  for (let day = 1; day <= daysInMonth; day += 7) {
    let sum = 0;
    for (let i = day; i < day + 7 && i <= daysInMonth; i++) {
      sum += kmByDate[`${year}-${String(month).padStart(2, '0')}-${String(i).padStart(2, '0')}`] ?? 0;
    }
    weeks.push(sum);
  }
  return weeks;
}

function kmByDateOf(rows: readonly Activity[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of rows) out[a.date] = (out[a.date] ?? 0) + a.distance;
  return out;
}

function monthlyKmForYear(rows: readonly Activity[], year: number): number[] {
  const out: number[] = Array(12).fill(0);
  for (const a of rows) {
    const d = parseLocalDate(a.date);
    if (d.getFullYear() === year) out[d.getMonth()] += a.distance;
  }
  return out;
}

export function VolumeLens({ activities, period, dispatch, filters, onFiltersChange, today }: {
  activities: Activity[];
  period: VolumePeriod;
  dispatch: (action: VolumeAction) => void;
  filters: Filters;
  onFiltersChange: (next: Filters) => void;
  today: Date;
}) {
  return (
    <>
      <VolumeControls period={period} dispatch={dispatch} filters={filters} onFiltersChange={onFiltersChange} today={today} />
      <View style={{ paddingHorizontal: 20, paddingTop: 18 }}>
        <VolumeContent activities={activities} period={period} filters={filters} today={today} />
      </View>
    </>
  );
}

function VolumeControls({ period, dispatch, filters, onFiltersChange, today }: {
  period: VolumePeriod;
  dispatch: (action: VolumeAction) => void;
  filters: Filters;
  onFiltersChange: (next: Filters) => void;
  today: Date;
}) {
  const c = useColors();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { scope, compare } = period;
  const active = filtersAreActive(filters);
  return (
    <View style={{ paddingHorizontal: 14 }}>
      <View style={{ paddingTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.paper2, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: c.line }}>
          {SCOPES.map(({ id, label }) => (
            <Pressable
              key={id}
              onPress={() => dispatch({ type: 'scope', scope: id })}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityState={{ selected: scope === id }}
              style={{ flex: 1, paddingVertical: 11, borderRadius: 9, backgroundColor: scope === id ? c.ink : 'transparent', alignItems: 'center' }}
            >
              <TText style={{ fontSize: 12, fontWeight: '500', color: scope === id ? c.paper : c.ink2 }}>{label}</TText>
            </Pressable>
          ))}
        </View>
        {canCompare(scope) && (
          <Pressable
            onPress={() => dispatch({ type: 'toggleCompare' })}
            accessibilityLabel={compare ? 'Turn off compare' : 'Turn on compare with another period'}
            accessibilityState={{ selected: compare !== null }}
            style={{
              paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10,
              backgroundColor: compare ? c.ink : c.paper2,
              borderWidth: 1, borderColor: compare ? c.ink : c.line,
            }}
          >
            <TText style={{ fontSize: 12, color: compare ? c.paper : c.ink }}>Compare</TText>
          </Pressable>
        )}
      </View>
      {scope !== 'all' && (
        <View style={{ paddingTop: 10, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <StepperButton onPress={() => dispatch({ type: 'step', dir: -1 })} label="‹" accessibilityLabel="Previous period" />
          <View style={{ minWidth: 128, paddingHorizontal: 8, alignItems: 'center' }}>
            <TText variant="monoMedium" style={{ fontSize: 14, color: c.ink }}>{labelVolumePeriod(period)}</TText>
          </View>
          <StepperButton onPress={() => dispatch({ type: 'step', dir: 1 })} label="›" accessibilityLabel="Next period" />
          {!isCurrentPeriod(period, today) && (
            <Pressable
              onPress={() => dispatch({ type: 'today', today })}
              hitSlop={10}
              accessibilityLabel="Jump to current period"
              style={{ marginLeft: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: c.paper2, borderWidth: 1, borderColor: c.line }}
            >
              <TText style={{ fontSize: 12, color: c.ink, fontWeight: '500' }}>Today</TText>
            </Pressable>
          )}
        </View>
      )}
      {compare && (
        <View style={{ paddingTop: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <TText style={{ fontSize: 12, color: c.ink3, marginRight: 4 }}>vs</TText>
          <StepperButton onPress={() => dispatch({ type: 'stepCompare', dir: -1 })} label="‹" accessibilityLabel="Previous compare period" />
          <View style={{ minWidth: 128, paddingHorizontal: 8, alignItems: 'center' }}>
            <TText variant="monoMedium" style={{ fontSize: 14, color: c.ink }}>{labelPeriod(compare)}</TText>
          </View>
          <StepperButton onPress={() => dispatch({ type: 'stepCompare', dir: 1 })} label="›" accessibilityLabel="Next compare period" />
        </View>
      )}
      <View style={{ paddingTop: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Pressable
          onPress={() => setFiltersOpen((v) => !v)}
          accessibilityLabel={filtersOpen ? 'Hide filters' : 'Show filters'}
          accessibilityState={{ expanded: filtersOpen, selected: active }}
          style={{
            paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14,
            backgroundColor: active ? c.ink : c.paper2,
            borderWidth: 1, borderColor: active ? c.ink : c.line,
          }}
        >
          <TText style={{ fontSize: 12, color: active ? c.paper : c.ink }}>{active ? 'Filters active' : 'Filters'}</TText>
        </Pressable>
        {active && (
          <Pressable
            onPress={() => onFiltersChange(DEFAULT_FILTERS)}
            accessibilityLabel="Clear filters"
            hitSlop={8}
            style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: c.paper2, borderWidth: 1, borderColor: c.line }}
          >
            <TText style={{ fontSize: 12, color: c.ink3 }}>Clear</TText>
          </Pressable>
        )}
      </View>
      {filtersOpen && <AnalyticsFilters value={filters} onChange={onFiltersChange} />}
    </View>
  );
}

function VolumeContent({ activities, period, filters, today }: {
  activities: Activity[];
  period: VolumePeriod;
  filters: Filters;
  today: Date;
}) {
  const c = useColors();
  const { units } = useAppState();
  const { scope, year, month, week, compare } = period;

  const filteredByLens = useMemo(() => {
    const inRange = (km: number) => km >= filters.minKm && (filters.maxKm >= 100 ? true : km <= filters.maxKm);
    return sortByDateAsc(activities).filter((a) => {
      if (!inRange(a.distance)) return false;
      if (filters.zones.size > 0) {
        const z = classifyAvgHr(a.avgHr || undefined);
        if (z === null || !filters.zones.has(z)) return false;
      }
      return true;
    });
  }, [activities, filters]);
  const inScope = useMemo(() => filterByScope(filteredByLens, scope, year, month, week), [filteredByLens, scope, year, month, week]);
  const scoped = useMemo(() => aggregate(inScope), [inScope]);
  const kmByDate = useMemo(() => kmByDateOf(filteredByLens), [filteredByLens]);
  const heatmap = useMemo(() => buildHeatmap(filteredByLens.map((a) => ({ date: a.date, distance: a.distance })), year, today), [filteredByLens, year, today]);
  const streaks = useMemo(() => computeStreaks(filteredByLens), [filteredByLens]);
  const monthlyKm = useMemo(() => monthlyKmForYear(filteredByLens, year), [filteredByLens, year]);
  const histogramCells = useMemo(() => distanceHistogram(inScope), [inScope]);
  const weeklyKm = useMemo(() => weeklyKmForMonth(kmByDate, year, month), [kmByDate, year, month]);
  const dailyKmThisWeek = useMemo(() => dailyKmForWeek(filteredByLens.map((a) => ({ date: a.date, distance: a.distance })), week), [filteredByLens, week]);
  const cumulative = useMemo(() => monthlyCumulative(filteredByLens.map((a) => ({ date: a.date, distance: a.distance }))), [filteredByLens]);
  const longestRunKm = useMemo(() => inScope.reduce((max, a) => Math.max(max, a.distance), 0), [inScope]);
  const climbM = useMemo(() => totalVerticalM(inScope.map((a) => ({ elev: a.elev }))), [inScope]);
  const punch = useMemo(() => punchCard(inScope), [inScope]);
  const weekly = useMemo(() => {
    const firstRun = filteredByLens.length > 0 ? parseLocalDate(filteredByLens[0].date) : null;
    const win = weeklyWindow(period, firstRun, today);
    if (!win) return null;
    const { weeks, ramp, biggest } = volumeWindow(filteredByLens, win.end, win.weeks);
    // A past period's ramp must use a week that finished inside the period, not the one straddling its end.
    const periodEnd = new Date(win.end.getFullYear(), win.end.getMonth(), win.end.getDate(), 23, 59, 59, 999);
    const asOf = periodEnd.getTime() < today.getTime() ? periodEnd : today;
    return {
      weeks,
      ramp,
      biggestKm: biggest?.km ?? null,
      rampNow: rampPct(weeklyVolume(filteredByLens, lastCompletedWeekEnd(win.end, asOf), 5)),
      longShare: longRunShare(weeks),
      label: scope === 'all' ? `Last ${weeks.length} weeks` : labelVolumePeriod(period),
    };
  }, [filteredByLens, period, scope, today]);

  const periodB = useMemo(() => (compare ? filterByPeriod(filteredByLens, compare) : null), [filteredByLens, compare]);
  const aggB = useMemo(() => (periodB ? aggregate(periodB) : null), [periodB]);
  const heatmapB = useMemo(() => {
    if (!periodB || compare?.kind !== 'year') return undefined;
    return buildHeatmap(periodB.map((a) => ({ date: a.date, distance: a.distance })), compare.year, today);
  }, [periodB, compare, today]);
  const monthlyKmB = useMemo(() => (periodB && compare?.kind === 'year' ? monthlyKmForYear(periodB, compare.year) : undefined), [periodB, compare]);
  const weeklyKmB = useMemo(() => (periodB && compare?.kind === 'month' ? weeklyKmForMonth(kmByDateOf(periodB), compare.year, compare.month) : undefined), [periodB, compare]);

  const shareSummary = useMemo<PeriodSummary>(() => {
    const base = { scope, label: labelVolumePeriod(period), totalKm: scoped.totalKm, runs: scoped.runs, totalSec: scoped.totalSec, longestKm: longestRunKm, units };
    if (scope === 'week') return { ...base, miniBars: dailyKmThisWeek, miniCaption: 'By day', streakDays: streaks.current };
    if (scope === 'month') {
      const daysInMonth = new Date(year, month, 0).getDate();
      const miniBars = Array.from({ length: daysInMonth }, (_, i) => kmByDate[`${year}-${String(month).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`] ?? 0);
      return { ...base, miniBars, miniCaption: 'By day', streakDays: streaks.longest };
    }
    if (scope === 'year') return { ...base, miniBars: monthlyKm, miniCaption: 'By month', streakDays: streaks.longest };
    // Last 24 months trimmed to the first non-zero, so 14 months of history doesn't get 10 empty bars.
    const monthlyTotals = new Map<string, number>();
    for (const a of filteredByLens) {
      const d = parseLocalDate(a.date);
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyTotals.set(k, (monthlyTotals.get(k) ?? 0) + a.distance);
    }
    const recent = Array.from(monthlyTotals.keys()).sort().slice(-24);
    return { ...base, miniBars: recent.map((k) => monthlyTotals.get(k) ?? 0), miniCaption: 'By month', streakDays: streaks.longest };
  }, [scope, period, year, month, scoped, longestRunKm, units, dailyKmThisWeek, streaks, kmByDate, monthlyKm, filteredByLens]);

  const shareCardRef = useRef<View>(null);
  const [sharingSummary, setSharingSummary] = useState(false);
  const [videoExporting, setVideoExporting] = useState(false);
  const shareMessage = `${shareSummary.label}: ${fmtDist(shareSummary.totalKm, units)} ${distUnit(units)} via Runstamp`;
  const handleShareSummary = useCallback(async () => {
    if (sharingSummary || !shareCardRef.current) return;
    setSharingSummary(true);
    try {
      const uri = await captureRef(shareCardRef, { format: 'png', quality: 1, result: 'tmpfile' });
      try {
        const perm = await MediaLibrary.requestPermissionsAsync(true);
        if (perm.granted) await MediaLibrary.createAssetAsync(uri);
      } catch {
        // Camera-roll save is best effort; the share sheet still works.
      }
      await Share.share({ url: uri, message: shareMessage });
    } catch (e) {
      Alert.alert('Couldn’t share', e instanceof Error ? e.message : String(e));
    } finally {
      setSharingSummary(false);
    }
  }, [sharingSummary, shareMessage]);

  const runsLabel = `${scoped.runs} ${scoped.runs === 1 ? 'run' : 'runs'} · ${fmtDist(scoped.totalKm, units)} ${distUnit(units)}`;
  const videoDims = { width: CHART_SHARE_FRAME_WIDTH * EXPORT_SCALE, height: CHART_SHARE_FRAME_HEIGHT * EXPORT_SCALE };

  return (
    <View>
      {compare && aggB ? (
        <Card style={{ backgroundColor: c.paper2 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Eyebrow style={{ color: c.ink3 }}>{labelVolumePeriod(period).toUpperCase()}</Eyebrow>
              <TText variant="monoMedium" style={{ fontSize: 30, lineHeight: 36, color: c.ink, letterSpacing: -0.8 }}>{fmtDist(scoped.totalKm, units)}</TText>
              <TText style={{ fontSize: 10, color: c.ink3 }}>{scoped.runs} {scoped.runs === 1 ? 'run' : 'runs'} · {fmtTime(scoped.totalSec)}</TText>
            </View>
            <View style={{ flex: 1 }}>
              <Eyebrow style={{ color: c.ink3 }}>{labelPeriod(compare).toUpperCase()}</Eyebrow>
              <TText variant="monoMedium" style={{ fontSize: 30, lineHeight: 36, color: c.ink2, letterSpacing: -0.8 }}>{fmtDist(aggB.totalKm, units)}</TText>
              <TText style={{ fontSize: 10, color: c.ink3 }}>{aggB.runs} {aggB.runs === 1 ? 'run' : 'runs'} · {fmtTime(aggB.totalSec)}</TText>
              <CompareDelta a={scoped.totalKm} b={aggB.totalKm} />
            </View>
          </View>
        </Card>
      ) : <TotalsStrip agg={scoped} />}

      {scoped.runs > 0 && (
        <View style={{ flexDirection: 'row', marginTop: 14, gap: 8 }}>
          <Pressable
            onPress={handleShareSummary}
            disabled={sharingSummary || videoExporting}
            style={({ pressed }) => [{
              flex: 1, padding: 12, borderRadius: 12,
              backgroundColor: c.paper2, borderWidth: 1, borderColor: c.line,
              flexDirection: 'row', alignItems: 'center', gap: 10,
              opacity: pressed || sharingSummary ? 0.6 : 1,
            }]}
          >
            {sharingSummary ? <ActivityIndicator size="small" color={c.ink2} /> : <Icon.share size={14} color={c.ink2} />}
            <View style={{ flex: 1 }}>
              <TText style={{ fontSize: 13, color: c.ink, fontWeight: '500' }}>
                Share {scope === 'all' ? 'lifetime' : shareSummary.label.toLowerCase()}
              </TText>
              <TText variant="mono" style={{ fontSize: 10, color: c.ink3, marginTop: 2, letterSpacing: 0.4 }}>
                {fmtDist(shareSummary.totalKm, units)} {distUnit(units)} · {shareSummary.runs} RUNS
              </TText>
            </View>
          </Pressable>
          <Pressable
            onPress={() => setVideoExporting(true)}
            disabled={sharingSummary || videoExporting}
            accessibilityLabel="Export as video"
            style={({ pressed }) => [{
              paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12,
              backgroundColor: c.ink, borderWidth: 1, borderColor: c.ink,
              flexDirection: 'row', alignItems: 'center', gap: 8,
              opacity: pressed || videoExporting ? 0.6 : 1,
            }]}
          >
            <Icon.play size={13} color={c.paper} />
            <TText style={{ fontSize: 13, color: c.paper, fontWeight: '500' }}>Video</TText>
          </Pressable>
        </View>
      )}

      {/* Mounted only while exporting; otherwise the off-screen frame repaints on every render. */}
      {videoExporting && (
        <VideoExportModal
          visible
          dims={{ width: PERIOD_SHARE_WIDTH * EXPORT_SCALE, height: PERIOD_SHARE_HEIGHT * EXPORT_SCALE }}
          renderFrame={(p) => <PeriodShareCard summary={shareSummary} progress={p} scale={EXPORT_SCALE} />}
          onCancel={() => setVideoExporting(false)}
          onComplete={async (uri) => {
            setVideoExporting(false);
            try {
              await shareExportedVideo(uri, shareMessage);
            } catch (e) {
              Alert.alert('Couldn’t share', e instanceof Error ? e.message : String(e));
            }
          }}
        />
      )}

      {/* Off-screen but still in the native view tree, so captureRef can read it. */}
      <View style={{ position: 'absolute', left: -10000, top: 0 }} pointerEvents="none">
        <View ref={shareCardRef} collapsable={false}>
          <PeriodShareCard summary={shareSummary} />
        </View>
      </View>

      {scope === 'week' && (
        <View style={{ marginTop: 24 }}>
          <ShareableChartCard
            title="By day"
            subtitle={`${labelVolumePeriod(period)} · ${runsLabel}`}
            explanation="Kilometres logged each day of the selected ISO week (Monday → Sunday)."
          >
            <DailyBars values={dailyKmThisWeek} />
          </ShareableChartCard>
        </View>
      )}

      {scope === 'month' && (
        <>
          <View style={{ marginTop: 24 }}>
            <ShareableChartCard
              title={`${MONTH_NAMES[month - 1]} ${year}`}
              subtitle={runsLabel}
              explanation="Calendar layout of the month. Each filled dot is a run; dot size scales with distance."
            >
              <MonthCalendarDots year={year} month={month} kmByDate={kmByDate} />
            </ShareableChartCard>
          </View>
          <View style={{ marginTop: 12 }}>
            <ShareableChartCard
              title="By week"
              subtitle={`${MONTH_NAMES[month - 1]} ${year}`}
              explanation="Total kilometres for each rolling 7-day window within the month."
            >
              <WeeklyBars values={weeklyKm} compare={weeklyKmB} />
            </ShareableChartCard>
          </View>
        </>
      )}

      {scope === 'year' && (
        <>
          <View style={{ marginTop: 24 }}>
            <ShareableChartCard
              title="Activity heatmap"
              subtitle={`${year} · ${runsLabel}`}
              explanation="One cell per day. Colour intensity scales with distance run that day. Reads like GitHub's contribution graph, except the streak that matters runs through your shoes."
              videoDims={videoDims}
              videoFrame={(p) => (
                <ChartShareFrame
                  title={`${year}\nin one square.`}
                  subtitle={runsLabel}
                  progress={p}
                  scale={EXPORT_SCALE}
                  renderChart={(cp) => <HeatmapCalendar grid={heatmap} progress={cp} />}
                />
              )}
            >
              <HeatmapCalendar grid={heatmap} ghost={heatmapB} />
            </ShareableChartCard>
          </View>
          <View style={{ marginTop: 12 }}>
            <ShareableChartCard
              title="By month"
              subtitle={`${year} · monthly distance`}
              explanation="Total kilometres run in each calendar month of the selected year. Useful for spotting build/taper patterns."
            >
              <MonthlyBars values={monthlyKm} compare={monthlyKmB} />
            </ShareableChartCard>
          </View>
          <View style={{ marginTop: 12 }}>
            <ShareableChartCard
              title="By distance"
              subtitle={`${year} · distance buckets`}
              explanation="How your runs distribute across distance ranges (e.g. 0–5 km, 5–10 km, …). A short-and-easy diet looks very different from one with regular long runs."
            >
              <DistanceHistogram cells={histogramCells} />
            </ShareableChartCard>
          </View>
        </>
      )}

      {scope === 'all' && (
        <View style={{ marginTop: 24 }}>
          <ShareableChartCard
            title="Cumulative distance"
            subtitle={`Lifetime · ${runsLabel}`}
            explanation="Running total of every kilometre logged across your full history, month by month. The slope is your training rate; flat stretches are breaks or injuries."
            videoDims={videoDims}
            videoFrame={(p) => (
              <ChartShareFrame
                title="Every kilometre,\nstacked."
                subtitle={`Lifetime · ${runsLabel}`}
                progress={p}
                scale={EXPORT_SCALE}
                renderChart={(cp) => <CumulativeChart series={cumulative} progress={cp} />}
              />
            )}
          >
            <CumulativeChart series={cumulative} />
          </ShareableChartCard>
        </View>
      )}

      {weekly && (
        <View style={{ marginTop: 12 }}>
          <WeeklyVolumeCard
            weeks={weekly.weeks}
            ramp={weekly.ramp}
            rampNowPct={weekly.rampNow}
            longRunShare={weekly.longShare}
            biggestKm={weekly.biggestKm}
            periodLabel={weekly.label}
          />
        </View>
      )}

      <View style={{ marginTop: 12 }}>
        <PunchCardCard card={punch} periodLabel={labelVolumePeriod(period)} />
      </View>

      {(scope === 'year' || scope === 'all') && (
        <>
          <SectionHeader title="Streaks" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <StatTile label="CURRENT" value={`${streaks.current}d`} />
            <StatTile label="LONGEST" value={`${streaks.longest}d`} />
          </View>
          {climbM > 0 && (
            <View style={{ marginTop: 12 }}>
              <ClimbingCard totalM={climbM} everests={everests(climbM)} comparison={comparison(climbM)} />
            </View>
          )}
        </>
      )}

      <SectionHeader title="Recent activity" />
      <View style={{ gap: 6 }}>
        {inScope.slice(-10).reverse().map((a) => <Row key={a.id} a={a} />)}
        {inScope.length === 0 && <NoneInScope scope={scope} />}
      </View>
    </View>
  );
}

function CompareDelta({ a, b }: { a: number; b: number }) {
  const c = useColors();
  const d = delta(a, b);
  const positive = d.abs >= 0;
  const sign = positive ? '+' : '';
  // A worse period reads ink2 with an arrow; solar is for earned moments.
  return (
    <TText variant="mono" style={{ fontSize: 10, color: positive ? c.moss : c.ink2, marginTop: 2 }}>
      {positive ? '' : '↓ '}{sign}{Math.round(d.abs)} km{d.pct === null ? '' : ` · ${sign}${d.pct}%`}
    </TText>
  );
}

function TotalsStrip({ agg }: { agg: Aggregate }) {
  const c = useColors();
  const { units } = useAppState();
  const hours = agg.totalSec / 3600;
  const climb = agg.elevM >= 10_000 ? `${(agg.elevM / 1000).toFixed(1)}k` : Math.round(agg.elevM).toLocaleString();
  const cells: readonly { label: string; value: string; unit?: string }[] = [
    { label: distUnit(units).toUpperCase(), value: fmtDistShort(agg.totalKm, units) },
    { label: 'RUNS', value: String(agg.runs) },
    { label: 'HOURS', value: hours < 10 ? hours.toFixed(1) : String(Math.round(hours)) },
    { label: 'CLIMB', value: climb, unit: 'm' },
  ];
  return (
    <View style={{ flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.line, paddingVertical: 10 }}>
      {cells.map((cell, i) => (
        <View key={cell.label} style={{ flex: 1, paddingLeft: i === 0 ? 0 : 10, borderLeftWidth: i === 0 ? 0 : 1, borderLeftColor: c.line }}>
          <Eyebrow style={{ fontSize: 9.5 }}>{cell.label}</Eyebrow>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2, marginTop: 2 }}>
            <TText variant="monoMedium" style={{ fontSize: 17, color: c.ink, letterSpacing: -0.5 }}>{cell.value}</TText>
            {cell.unit && <TText style={{ fontSize: 10, color: c.ink3 }}>{cell.unit}</TText>}
          </View>
        </View>
      ))}
    </View>
  );
}
