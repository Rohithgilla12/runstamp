import React, { useMemo } from 'react';
import { View } from 'react-native';
import type { Activity } from '../../data/models';
import { sortByDateAsc } from '../../analytics/sortByDate';
import { buildLoadSeries, hasAnyHr } from '../../analytics/trainingLoad';
import { acwrRisk, acwrSeries, currentACWR } from '../../analytics/acwr';
import { currentVo2, deltaVo2, vo2Series } from '../../analytics/vo2max';
import { cadenceSeries, currentCadence, deltaCadence } from '../../analytics/cadence';
import { buildRacePredictor } from '../../analytics/racePredictor';
import { decouplingSeries, recentAvg } from '../../analytics/decoupling';
import { currentStride, deltaStride, strideSeries } from '../../analytics/strideLength';
import { mafHr, mafImprovementSec, mafPaceSeries } from '../../analytics/maf';
import { gapTaxSeries, lifetimeAvgTax } from '../../analytics/gap';
import { efficiencySeries, efficiencyTrend } from '../../analytics/efficiency';
import { easyShare, weeklyIntensity } from '../../analytics/intensity';
import { rampPct, weeklyVolume } from '../../analytics/volume';
import { lastCompletedWeekEnd } from '../../analytics/week';
import { buildTrainingBrief } from '../../analytics/trainingBrief';
import { ACWRCard } from '../../design/charts/ACWRCard';
import { CadenceCard } from '../../design/charts/CadenceCard';
import { ClimbingTaxCard } from '../../design/charts/ClimbingTaxCard';
import { EfficiencyCard } from '../../design/charts/EfficiencyCard';
import { IntensityCard } from '../../design/charts/IntensityCard';
import { TrainingBriefCard } from '../../design/charts/TrainingBriefCard';
import { DecouplingCard } from '../../design/charts/DecouplingCard';
import { FormChartCard } from '../../design/charts/FormChartCard';
import { MafPaceCard } from '../../design/charts/MafPaceCard';
import { RacePredictorCard } from '../../design/charts/RacePredictorCard';
import { StrideLengthCard } from '../../design/charts/StrideLengthCard';
import { Vo2MaxCard } from '../../design/charts/Vo2MaxCard';
import { useColors } from '../../design/theme';
import { TText } from '../../design/typography';
import { useBestEfforts } from '../../state/useBestEfforts';

export function FitnessLens({ activities, today, hrMax, hrResting, birthYear, needsHrProfile, onTapProfile }: {
  activities: Activity[];
  today: Date;
  hrMax: number;
  hrResting: number;
  birthYear?: number;
  needsHrProfile: boolean;
  onTapProfile: () => void;
}) {
  const c = useColors();
  const { efforts } = useBestEfforts();
  const runs = useMemo(() => sortByDateAsc(activities), [activities]);

  const load = useMemo(() => buildLoadSeries(
    runs.map((a) => ({ date: a.date, distance: a.distance, seconds: a.seconds, avgHr: a.avgHr })),
    today,
    hrMax,
    hrResting,
  ), [runs, today, hrMax, hrResting]);
  const hrBased = useMemo(() => hasAnyHr(runs), [runs]);
  const acwr = useMemo(() => acwrSeries(load), [load]);
  const acwrNow = currentACWR(acwr);
  const intensity = useMemo(() => weeklyIntensity(runs, today, 8, hrMax, hrResting), [runs, today, hrMax, hrResting]);
  const efficiency = useMemo(() => efficiencySeries(runs, hrMax, hrResting), [runs, hrMax, hrResting]);
  const efficiencyFit = useMemo(() => efficiencyTrend(efficiency, 6, today), [efficiency, today]);
  const brief = useMemo(() => buildTrainingBrief({
    acwr: acwrNow,
    rampPct: rampPct(weeklyVolume(runs, lastCompletedWeekEnd(today, today), 5)),
    efficiencyTrendPct: efficiencyFit?.pct ?? null,
    easyShare: easyShare(intensity),
    tsb: load.length > 0 ? load[load.length - 1].tsb : null,
  }), [acwrNow, runs, today, efficiencyFit, intensity, load]);

  const vo2 = useMemo(() => vo2Series(runs.map((a) => ({ date: a.date, vo2max: a.vo2max }))), [runs]);
  const cadence = useMemo(() => cadenceSeries(runs.map((a) => ({ date: a.date, cadence: a.cadence }))), [runs]);
  const stride = useMemo(() => strideSeries(runs.map((a) => ({ date: a.date, distance: a.distance, seconds: a.seconds, cadence: a.cadence }))), [runs]);
  const decoupling = useMemo(() => decouplingSeries(runs.map((a) => ({ date: a.date, splits: a.splits }))), [runs]);
  const gapTrend = useMemo(() => gapTaxSeries(runs.map((a) => ({ date: a.date, pace: a.pace, gapPace: a.gapPace, distance: a.distance }))), [runs]);
  const mafCap = useMemo(() => (birthYear ? mafHr(birthYear, 0, today) : null), [birthYear, today]);
  const mafTrend = useMemo(() => {
    if (!mafCap) return [];
    return mafPaceSeries(runs.map((a) => ({ date: a.date, pace: a.pace, avgHr: a.avgHr || undefined, distance: a.distance })), mafCap);
  }, [runs, mafCap]);
  const racePredictor = useMemo(() => buildRacePredictor(
    efforts.map((e) => ({ distanceM: e.distanceM, timeSeconds: e.timeSeconds, achievedAt: e.achievedAt })),
    runs.map((a) => ({ date: a.date, distance: a.distance, seconds: a.seconds })),
    today,
  ), [efforts, runs, today]);

  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
      <TText variant="mono" style={{ fontSize: 10, color: c.ink3, letterSpacing: 0.2 }}>As of today · trailing 28 days</TText>
      <View style={{ marginTop: 12, gap: 12 }}>
        <TrainingBriefCard rows={brief} />
        <IntensityCard weeks={intensity} />
        <EfficiencyCard series={efficiency} trend={efficiencyFit} now={today} />
        <FormChartCard series={load} isHrBased={hrBased} needsHrProfile={hrBased && needsHrProfile} onTapProfile={onTapProfile} />
        {acwr.length > 0 && <ACWRCard series={acwr} current={acwrNow} risk={acwrRisk(acwrNow)} />}
        {vo2.length > 0 && <Vo2MaxCard series={vo2} current={currentVo2(vo2) ?? 0} delta28d={deltaVo2(vo2)} />}
        {(mafTrend.length > 0 || !birthYear) && (
          <MafPaceCard
            series={mafTrend}
            mafHrThreshold={mafCap ?? 0}
            improvementSec={mafImprovementSec(mafTrend)}
            needsBirthYear={!birthYear}
            onTapProfile={onTapProfile}
          />
        )}
        {decoupling.length > 0 && <DecouplingCard series={decoupling} recent={recentAvg(decoupling, 4)} />}
        {cadence.length > 0 && <CadenceCard series={cadence} current={currentCadence(cadence) ?? 0} delta28d={deltaCadence(cadence)} />}
        {stride.length > 0 && <StrideLengthCard series={stride} current={currentStride(stride) ?? 0} delta28d={deltaStride(stride)} />}
        {gapTrend.length > 0 && <ClimbingTaxCard series={gapTrend} lifetimeAvgSec={lifetimeAvgTax(gapTrend)} />}
        {racePredictor && <RacePredictorCard result={racePredictor} />}
      </View>
    </View>
  );
}
