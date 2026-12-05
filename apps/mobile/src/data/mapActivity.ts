import type { ApiActivity } from '@runstamp/shared-types';
import type { Activity, ActivityKind } from './models';

export function mapApiToActivity(a: ApiActivity): Activity {
  const started = new Date(a.startedAt);
  const yyyy = started.getFullYear();
  const mm = String(started.getMonth() + 1).padStart(2, '0');
  const dd = String(started.getDate()).padStart(2, '0');
  const date = `${yyyy}-${mm}-${dd}`;
  const day = started.toLocaleDateString(undefined, { weekday: 'short' });
  const hh = String(started.getHours()).padStart(2, '0');
  const mi = String(started.getMinutes()).padStart(2, '0');
  const time = `${hh}:${mi}`;

  const distanceKm = a.distanceM / 1000;
  const pace = a.avgPaceSPerKm ?? (distanceKm > 0 ? a.elapsedSec / distanceKm : 0);

  return {
    id: a.id,
    source: a.source,
    externalId: a.externalId,
    date,
    day,
    time,
    title: a.title?.trim() || synthesizeTitle(started, distanceKm, a.city),
    place: [a.city, a.country].filter(Boolean).join(', ') || '—',
    city: a.city ?? '',
    country: a.country ?? '',
    categoryLabel: a.categoryLabel?.trim() || undefined,
    distance: Number(distanceKm.toFixed(2)),
    seconds: a.elapsedSec,
    elev: Math.round(a.elevationM ?? 0),
    pace: Math.round(pace),
    gapPace: a.gapSecPerKm && a.gapSecPerKm > 0 ? Math.round(a.gapSecPerKm) : undefined,
    avgHr: a.avgHr ?? 0,
    maxHr: a.maxHr ?? 0,
    cal: a.calories ?? 0,
    cadence: a.cadenceSpm ? Math.round(a.cadenceSpm) : undefined,
    vo2max: a.vo2maxMlKgMin && a.vo2maxMlKgMin > 0 ? Number(a.vo2maxMlKgMin.toFixed(1)) : undefined,
    power: a.runningPowerW && a.runningPowerW > 0 ? Math.round(a.runningPowerW) : undefined,
    startLat: typeof a.startLat === 'number' ? a.startLat : undefined,
    startLon: typeof a.startLon === 'number' ? a.startLon : undefined,
    weather: { t: 22, w: '—', icon: 'clear' },
    kind: inferKind(a, distanceKm),
  };
}

// Apple Health workouts arrive with no title. "Untitled run" looked grim, so
// synthesize one Strava-style: "Morning run" / "Afternoon run" / "Evening run"
// / "Night run", with the city suffixed when we've geocoded it. Long runs get
// a "Long" prefix so a 24 km Sunday looks meaningfully different in the list.
// The user can still long-press the title on Activity to override.
function synthesizeTitle(when: Date, distanceKm: number, city: string | undefined): string {
  const hour = when.getHours();
  const slot =
    hour >= 4 && hour < 12 ? 'Morning' :
    hour >= 12 && hour < 17 ? 'Afternoon' :
    hour >= 17 && hour < 21 ? 'Evening' :
    'Night';
  // Race names only within GPS overshoot of the race distance; a 32 km run is
  // a long run, not a half marathon.
  const noun =
    distanceKm >= 44 ? 'ultra' :
    distanceKm >= 42 ? 'marathon' :
    distanceKm >= 21 && distanceKm < 22.5 ? 'half marathon' :
    distanceKm >= 18 ? 'long run' :
    'run';
  const base = `${slot} ${noun}`;
  const trimmedCity = city?.trim();
  return trimmedCity ? `${base} in ${trimmedCity}` : base;
}

function inferKind(a: ApiActivity, distanceKm: number): ActivityKind {
  if (distanceKm >= 20) return 'long';
  if (a.maxHr && a.avgHr && a.maxHr - a.avgHr > 20) return 'workout';
  if (a.avgHr && a.avgHr < 140) return 'easy';
  return 'easy';
}
