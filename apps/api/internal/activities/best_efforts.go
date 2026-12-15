package activities

import (
	"context"
	"fmt"
	"math"
	"time"

	"github.com/jackc/pgx/v5"
)

// BestEffort is the fastest contiguous segment covering DistanceM, in seconds.
type BestEffort struct {
	DistanceM   int
	TimeSeconds int
}

// Physical upper bounds for running segment best efforts:
//   - maxAvgSpeedMS: 10.0 m/s (1:40/km; faster than the 1K world record ~2:12).
//     Rejects sub-second / compressed-timestamp series and rounding-to-zero.
//   - maxStepSpeedMS: 12.0 m/s (43.2 km/h) over steps > 50 m. Any single step
//     exceeding this is a GPS teleport and cannot sit inside a valid window.
const (
	maxAvgSpeedMS  = 10.0
	maxStepSpeedMS = 12.0
	teleportMinM   = 50.0
)

type PRDistance struct {
	Meters int
	Label  string
}

// PRDistances drive segment best efforts and PRs; keep in sync with the profile PB distances.
var PRDistances = []PRDistance{
	{1000, "1K"},
	{1609, "1 mile"},
	{5000, "5K"},
	{10000, "10K"},
	{21097, "Half marathon"},
	{42195, "Marathon"},
}

// ComputeBestEfforts finds, for each target distance the run is long enough to
// contain, the fastest contiguous segment covering exactly that distance.
// Inputs are aligned cumulative distance (m) and elapsed time (s), both
// monotonically non-decreasing and the same length. Returns nil for unusable
// input.
func ComputeBestEfforts(distanceM, timeSec []float64) []BestEffort {
	n := len(distanceM)
	if n < 2 || len(timeSec) != n {
		return nil
	}
	total := distanceM[n-1] - distanceM[0]
	out := make([]BestEffort, 0, len(PRDistances))
	for _, d := range PRDistances {
		target := d.Meters
		if total < float64(target) {
			continue
		}
		if best := bestSegmentTime(distanceM, timeSec, float64(target)); best > 0 {
			secs := int(best + 0.5)
			if secs >= 1 {
				out = append(out, BestEffort{DistanceM: target, TimeSeconds: secs})
			}
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func isValidEffortStep(d0, d1, t0, t1 float64) bool {
	if math.IsNaN(d0) || math.IsNaN(d1) || math.IsNaN(t0) || math.IsNaN(t1) ||
		math.IsInf(d0, 0) || math.IsInf(d1, 0) || math.IsInf(t0, 0) || math.IsInf(t1, 0) {
		return false
	}
	dd := d1 - d0
	dt := t1 - t0
	if dd < 0 || dt < 0 {
		return false
	}
	if dd > teleportMinM && (dt <= 0 || dd/dt > maxStepSpeedMS) {
		return false
	}
	return true
}

// bestSegmentTime returns the minimum seconds to cover exactly `target` meters
// over any contiguous valid window that starts at a sample and ends at the
// interpolated point `target` meters later. Returns 0 if no valid window
// reaches target at a physically plausible running speed.
func bestSegmentTime(distanceM, timeSec []float64, target float64) float64 {
	n := len(distanceM)
	minSeg := target / maxAvgSpeedMS
	best := 0.0
	i := 0
	j := 0
	for i < n {
		if j <= i {
			j = i + 1
		}
		invalidAt := -1
		for j < n {
			if !isValidEffortStep(distanceM[j-1], distanceM[j], timeSec[j-1], timeSec[j]) {
				invalidAt = j
				break
			}
			if distanceM[j]-distanceM[i] >= target {
				break
			}
			j++
		}
		if invalidAt != -1 {
			// Window cannot cross a GPS teleport or non-monotonic step; restart after it.
			i = invalidAt
			j = invalidAt
			continue
		}
		if j >= n {
			break // no later start can reach target either
		}
		// Window [i, j] has only valid steps and covers >= target. Interpolate the
		// time at exactly distanceM[i] + target between samples j-1 and j.
		segEnd := distanceM[i] + target
		d0, d1 := distanceM[j-1], distanceM[j]
		t0, t1 := timeSec[j-1], timeSec[j]
		endTime := t1
		if d1 > d0 {
			endTime = t0 + (segEnd-d0)/(d1-d0)*(t1-t0)
		}
		if seg := endTime - timeSec[i]; seg >= minSeg && (best == 0 || seg < best) {
			best = seg
		}
		i++
	}
	return best
}

type PersonalRecord struct {
	PRDistance
	TimeSeconds int
	StartedAt   time.Time
	ActivityID  string
}

// PersonalRecords skips distances with no plausible effort.
func (r *Repository) PersonalRecords(ctx context.Context, userID string) ([]PersonalRecord, error) {
	meters := make([]int32, len(PRDistances))
	for i, d := range PRDistances {
		meters[i] = int32(d.Meters)
	}
	rows, err := r.pool.Query(ctx, `
SELECT DISTINCT ON (abe.distance_m) abe.distance_m, abe.time_seconds, a.started_at, a.id
FROM activity_best_efforts abe
JOIN activities a ON a.id = abe.activity_id
WHERE a.user_id = $1
  AND a.dupe_of IS NULL
  AND a.sport = 'run'
  AND abe.distance_m = ANY($2::int[])
  AND abe.time_seconds >= GREATEST(1, abe.distance_m / 10)
ORDER BY abe.distance_m ASC, abe.time_seconds ASC`, userID, meters)
	if err != nil {
		return nil, fmt.Errorf("activities: personal records: %w", err)
	}
	labels := make(map[int]string, len(PRDistances))
	for _, d := range PRDistances {
		labels[d.Meters] = d.Label
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (PersonalRecord, error) {
		var pr PersonalRecord
		err := row.Scan(&pr.Meters, &pr.TimeSeconds, &pr.StartedAt, &pr.ActivityID)
		pr.Label = labels[pr.Meters]
		return pr, err
	})
}
