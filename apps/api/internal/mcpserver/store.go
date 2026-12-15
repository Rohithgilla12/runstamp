package mcpserver

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"time"

	"github.com/jackc/pgerrcode"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/activities"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/export"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/stamps"
)

// store filters every query on the token's user and on canonical activities, as the app does.
type store struct {
	pool *pgxpool.Pool
}

const dateLayout = "2006-01-02"

// isNotFound treats a malformed uuid like a missing row.
func isNotFound(err error) bool {
	var pgErr *pgconn.PgError
	return errors.Is(err, pgx.ErrNoRows) || (errors.As(err, &pgErr) && pgErr.Code == pgerrcode.InvalidTextRepresentation)
}

func formatTime(t time.Time) string { return t.UTC().Format(time.RFC3339) }

func formatDatePtr(t *time.Time) *string {
	if t == nil {
		return nil
	}
	s := t.UTC().Format(dateLayout)
	return &s
}

func round(v float64, places int) float64 {
	p := math.Pow(10, float64(places))
	return math.Round(v*p) / p
}

// paceSecPerKm is nil under 10 m, where pace means nothing.
func paceSecPerKm(seconds, distanceM float64) *float64 {
	if distanceM < 10 || seconds <= 0 {
		return nil
	}
	v := round(seconds/(distanceM/1000), 1)
	return &v
}

func (s *store) profile(ctx context.Context, userID string) (ProfileOutput, error) {
	var out ProfileOutput
	var distanceM float64
	var first, latest *time.Time
	err := s.pool.QueryRow(ctx, `
SELECT u.display_name, u.handle, u.home_city, u.units, u.hr_max, u.hr_resting, u.birth_year, u.annual_distance_goal,
       count(a.id), COALESCE(sum(a.distance_m), 0)::float8,
       COALESCE(sum(COALESCE(a.moving_seconds, a.elapsed_seconds)), 0)::int,
       min(a.started_at), max(a.started_at)
FROM users u
LEFT JOIN activities a ON a.user_id = u.id AND a.dupe_of IS NULL
WHERE u.id = $1
GROUP BY u.id`, userID).Scan(
		&out.DisplayName, &out.Handle, &out.HomeCity, &out.Units, &out.HRMaxBpm, &out.HRRestingBpm, &out.BirthYear, &out.AnnualDistanceGoalKm,
		&out.RunCount, &distanceM, &out.MovingTimeSec, &first, &latest)
	if err != nil {
		return out, fmt.Errorf("profile: %w", err)
	}
	out.DistanceKm = round(distanceM/1000, 2)
	out.AvgPaceSecPerKm = paceSecPerKm(float64(out.MovingTimeSec), distanceM)
	out.FirstRunDate = formatDatePtr(first)
	out.LatestRunDate = formatDatePtr(latest)
	return out, nil
}

const summaryColumns = `a.id, a.started_at, a.title, a.sport, a.category_label, a.distance_m, a.moving_seconds,
  a.elapsed_seconds, a.avg_pace_s_per_km, a.gap_seconds_per_km, a.avg_hr, a.max_hr, a.elevation_gain_m,
  a.cadence_spm, a.location_city, a.location_country, a.source`

func summaryDest(a *ActivitySummary, startedAt *time.Time, distanceM *float64) []any {
	return []any{&a.ID, startedAt, &a.Title, &a.Sport, &a.Category, distanceM, &a.MovingTimeSec,
		&a.ElapsedTimeSec, &a.PaceSecPerKm, &a.GapSecPerKm, &a.AvgHrBpm, &a.MaxHrBpm, &a.ElevationGainM,
		&a.CadenceSpm, &a.City, &a.Country, &a.Source}
}

func finishSummary(a *ActivitySummary, startedAt time.Time, distanceM float64) {
	a.StartedAt = formatTime(startedAt)
	a.DistanceKm = round(distanceM/1000, 3)
	if a.PaceSecPerKm == nil {
		secs := a.ElapsedTimeSec
		if a.MovingTimeSec != nil {
			secs = *a.MovingTimeSec
		}
		a.PaceSecPerKm = paceSecPerKm(float64(secs), distanceM)
	}
}

type dateRange struct {
	from, to *time.Time
}

// parseDateRange treats to as inclusive, so the range ends at the next midnight.
func parseDateRange(from, to string) (dateRange, error) {
	var r dateRange
	if from != "" {
		t, err := time.Parse(dateLayout, from)
		if err != nil {
			return r, userError("from must be YYYY-MM-DD")
		}
		r.from = &t
	}
	if to != "" {
		t, err := time.Parse(dateLayout, to)
		if err != nil {
			return r, userError("to must be YYYY-MM-DD")
		}
		end := t.AddDate(0, 0, 1)
		r.to = &end
	}
	if r.from != nil && r.to != nil && !r.from.Before(*r.to) {
		return r, userError("from must not be after to")
	}
	return r, nil
}

func clamp(v, def, max int) int {
	if v <= 0 {
		return def
	}
	return min(v, max)
}

func (s *store) listActivities(ctx context.Context, userID string, in ListActivitiesInput) (ListActivitiesOutput, error) {
	rng, err := parseDateRange(in.From, in.To)
	if err != nil {
		return ListActivitiesOutput{}, err
	}
	out := ListActivitiesOutput{
		Activities: []ActivitySummary{},
		Limit:      clamp(in.Limit, 50, 200),
		Offset:     max(in.Offset, 0),
	}
	const where = `a.user_id = $1 AND a.dupe_of IS NULL
  AND ($2::timestamptz IS NULL OR a.started_at >= $2)
  AND ($3::timestamptz IS NULL OR a.started_at < $3)`
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM activities a WHERE `+where, userID, rng.from, rng.to).Scan(&out.Total); err != nil {
		return out, fmt.Errorf("count activities: %w", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT `+summaryColumns+` FROM activities a WHERE `+where+`
ORDER BY a.started_at DESC LIMIT $4 OFFSET $5`, userID, rng.from, rng.to, out.Limit, out.Offset)
	if err != nil {
		return out, fmt.Errorf("list activities: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var a ActivitySummary
		var startedAt time.Time
		var distanceM float64
		if err := rows.Scan(summaryDest(&a, &startedAt, &distanceM)...); err != nil {
			return out, fmt.Errorf("scan activity: %w", err)
		}
		finishSummary(&a, startedAt, distanceM)
		out.Activities = append(out.Activities, a)
	}
	return out, rows.Err()
}

// parseSplits decodes stored splits; an unrecognised shape yields none.
func parseSplits(raw []byte) []Split {
	var stored []struct {
		Index       int      `json:"index"`
		DistanceM   float64  `json:"distanceM"`
		DurationSec float64  `json:"durationSec"`
		AvgHR       *float64 `json:"avgHr"`
	}
	if len(raw) == 0 || json.Unmarshal(raw, &stored) != nil {
		return []Split{}
	}
	out := make([]Split, len(stored))
	for i, sp := range stored {
		out[i] = Split{
			Index:        sp.Index,
			DistanceM:    sp.DistanceM,
			DurationSec:  sp.DurationSec,
			PaceSecPerKm: paceSecPerKm(sp.DurationSec, sp.DistanceM),
			AvgHrBpm:     sp.AvgHR,
		}
	}
	return out
}

var errActivityNotFound = userError("activity not found")

func (s *store) activity(ctx context.Context, userID, id string) (ActivityDetail, error) {
	var d ActivityDetail
	var startedAt time.Time
	var distanceM float64
	var splits []byte
	dest := append(summaryDest(&d.ActivitySummary, &startedAt, &distanceM),
		&d.ExternalID, &d.Notes, &d.Calories, &d.AvgSpeedMps, &d.RunningPowerW, &d.VerticalOscillationCm,
		&d.GroundContactMs, &d.StrideLengthM, &d.Vo2maxMlKgMin, &d.HasStreams, &splits)
	err := s.pool.QueryRow(ctx, `SELECT `+summaryColumns+`,
  a.external_id, a.notes, a.calories, a.avg_speed_m_s, a.running_power_w, a.vertical_oscillation_cm,
  a.ground_contact_ms, a.stride_length_m, a.vo2max_ml_kg_min, a.has_streams, a.splits
FROM activities a
WHERE a.id = $1 AND a.user_id = $2 AND a.dupe_of IS NULL`, id, userID).Scan(dest...)
	if isNotFound(err) {
		return d, errActivityNotFound
	}
	if err != nil {
		return d, fmt.Errorf("get activity: %w", err)
	}
	finishSummary(&d.ActivitySummary, startedAt, distanceM)
	d.Splits = parseSplits(splits)

	labels := make(map[int]string, len(activities.PRDistances))
	for _, pr := range activities.PRDistances {
		labels[pr.Meters] = pr.Label
	}
	rows, err := s.pool.Query(ctx, `
SELECT distance_m, time_seconds FROM activity_best_efforts
WHERE activity_id = $1 AND time_seconds >= GREATEST(1, distance_m / 10)
ORDER BY distance_m`, d.ID)
	if err != nil {
		return d, fmt.Errorf("activity best efforts: %w", err)
	}
	d.BestEfforts, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (RunBestEffort, error) {
		var be RunBestEffort
		err := row.Scan(&be.DistanceM, &be.TimeSeconds)
		be.Label = labels[be.DistanceM]
		return be, err
	})
	if err != nil {
		return d, fmt.Errorf("scan best efforts: %w", err)
	}
	if d.BestEfforts == nil {
		d.BestEfforts = []RunBestEffort{}
	}
	return d, nil
}

func (s *store) streams(ctx context.Context, userID string, in GetStreamsInput) (StreamsOutput, error) {
	var startedAt time.Time
	var elapsedSec int
	err := s.pool.QueryRow(ctx, `SELECT started_at, elapsed_seconds FROM activities WHERE id = $1 AND user_id = $2 AND dupe_of IS NULL`,
		in.ID, userID).Scan(&startedAt, &elapsedSec)
	if isNotFound(err) {
		return StreamsOutput{}, errActivityNotFound
	}
	if err != nil {
		return StreamsOutput{}, fmt.Errorf("stream owner: %w", err)
	}

	// Only allowlisted types are ever read, so latlng never leaves the database.
	rows, err := s.pool.Query(ctx, `SELECT type, data FROM activity_streams WHERE activity_id = $1 AND type = ANY($2)`,
		in.ID, streamTypes())
	if err != nil {
		return StreamsOutput{}, fmt.Errorf("list streams: %w", err)
	}
	stored := map[string]*export.NumericStream{}
	for rows.Next() {
		var typ string
		var data []byte
		if err := rows.Scan(&typ, &data); err != nil {
			rows.Close()
			return StreamsOutput{}, fmt.Errorf("scan stream: %w", err)
		}
		if ns := export.ParseNumericStream(data); ns != nil {
			stored[typ] = ns
		}
	}
	if err := rows.Err(); err != nil {
		return StreamsOutput{}, fmt.Errorf("list streams: %w", err)
	}
	return buildStreams(in.ID, stored, startedAt, float64(elapsedSec), clamp(in.MaxPoints, 300, 2000)), nil
}

func (s *store) trainingSummary(ctx context.Context, userID string, in TrainingSummaryInput, now time.Time) (TrainingSummaryOutput, error) {
	groupBy := in.GroupBy
	if groupBy == "" {
		groupBy = "week"
	}
	if groupBy != "week" && groupBy != "month" {
		return TrainingSummaryOutput{}, userError("groupBy must be week or month")
	}
	if in.To == "" {
		in.To = now.UTC().Format(dateLayout)
	}
	rng, err := parseDateRange(in.From, in.To)
	if err != nil {
		return TrainingSummaryOutput{}, err
	}
	if rng.from == nil {
		from := rng.to.AddDate(0, 0, -366)
		rng.from = &from
	}
	out := TrainingSummaryOutput{
		From:    rng.from.Format(dateLayout),
		To:      in.To,
		GroupBy: groupBy,
		Buckets: []TrainingBucket{},
	}
	rows, err := s.pool.Query(ctx, `
SELECT date_trunc($4, started_at AT TIME ZONE 'UTC')::date,
       count(*),
       sum(distance_m)::float8,
       sum(COALESCE(moving_seconds, elapsed_seconds))::int,
       max(distance_m)::float8,
       COALESCE(sum(elevation_gain_m), 0)::float8
FROM activities
WHERE user_id = $1 AND dupe_of IS NULL AND started_at >= $2 AND started_at < $3
GROUP BY 1
ORDER BY 1`, userID, rng.from, rng.to, groupBy)
	if err != nil {
		return out, fmt.Errorf("training summary: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var b TrainingBucket
		var period time.Time
		var distanceM, longestM float64
		if err := rows.Scan(&period, &b.Runs, &distanceM, &b.MovingTimeSec, &longestM, &b.ElevationGainM); err != nil {
			return out, fmt.Errorf("scan bucket: %w", err)
		}
		b.PeriodStart = period.Format(dateLayout)
		b.DistanceKm = round(distanceM/1000, 2)
		b.LongestRunKm = round(longestM/1000, 2)
		b.ElevationGainM = round(b.ElevationGainM, 1)
		b.AvgPaceSecPerKm = paceSecPerKm(float64(b.MovingTimeSec), distanceM)
		out.Buckets = append(out.Buckets, b)
	}
	return out, rows.Err()
}

func (s *store) personalRecords(ctx context.Context, userID string) (PersonalRecordsOutput, error) {
	prs, err := activities.NewRepository(s.pool).PersonalRecords(ctx, userID)
	if err != nil {
		return PersonalRecordsOutput{}, err
	}
	out := PersonalRecordsOutput{Records: make([]PersonalRecord, len(prs))}
	for i, pr := range prs {
		out.Records[i] = PersonalRecord{
			DistanceM:    pr.Meters,
			Label:        pr.Label,
			TimeSeconds:  pr.TimeSeconds,
			PaceSecPerKm: round(float64(pr.TimeSeconds)/(float64(pr.Meters)/1000), 1),
			AchievedAt:   formatTime(pr.StartedAt),
			ActivityID:   pr.ActivityID,
		}
	}
	return out, nil
}

func (s *store) stamps(ctx context.Context, userID string) (StampsOutput, error) {
	earned, err := stamps.NewRepository(s.pool).ListEarnedForUser(ctx, userID)
	if err != nil {
		return StampsOutput{}, err
	}
	defs := make(map[string]stamps.Definition, len(stamps.Catalog))
	for _, d := range stamps.Catalog {
		defs[d.ID] = d
	}
	out := StampsOutput{Stamps: make([]Stamp, 0, len(earned))}
	for _, e := range earned {
		def, ok := defs[e.StampID]
		if !ok {
			continue
		}
		out.Stamps = append(out.Stamps, Stamp{
			StampID:     e.StampID,
			Name:        def.Name,
			Description: def.Description,
			Tier:        def.Tier,
			Category:    def.Category,
			EarnedAt:    formatTime(e.EarnedAt),
			ActivityID:  e.ActivityID,
		})
	}
	return out, nil
}

func (s *store) places(ctx context.Context, userID string) (PlacesOutput, error) {
	rows, err := s.pool.Query(ctx, `
SELECT location_city, location_country, count(*), sum(distance_m)::float8, min(started_at), max(started_at)
FROM activities
WHERE user_id = $1 AND dupe_of IS NULL AND (location_city IS NOT NULL OR location_country IS NOT NULL)
GROUP BY location_city, location_country`, userID)
	if err != nil {
		return PlacesOutput{}, fmt.Errorf("places: %w", err)
	}
	type placeRow struct {
		city, country *string
		runs          int
		distanceM     float64
		first, latest time.Time
	}
	placeRows, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (placeRow, error) {
		var p placeRow
		err := row.Scan(&p.city, &p.country, &p.runs, &p.distanceM, &p.first, &p.latest)
		return p, err
	})
	if err != nil {
		return PlacesOutput{}, fmt.Errorf("scan places: %w", err)
	}

	out := PlacesOutput{Cities: []CityPlace{}, Countries: []CountryPlace{}}
	type countryAgg struct {
		CountryPlace
		distanceM     float64
		first, latest time.Time
	}
	countries := map[string]*countryAgg{}
	for _, p := range placeRows {
		if p.city != nil {
			out.Cities = append(out.Cities, CityPlace{
				City: *p.city, Country: p.country, Runs: p.runs, DistanceKm: round(p.distanceM/1000, 2),
				FirstRunDate: p.first.UTC().Format(dateLayout), LatestRunDate: p.latest.UTC().Format(dateLayout),
			})
		}
		if p.country == nil {
			continue
		}
		c, ok := countries[*p.country]
		if !ok {
			c = &countryAgg{CountryPlace: CountryPlace{Country: *p.country}, first: p.first, latest: p.latest}
			countries[*p.country] = c
		}
		if p.city != nil {
			c.Cities++
		}
		c.Runs += p.runs
		c.distanceM += p.distanceM
		if p.first.Before(c.first) {
			c.first = p.first
		}
		if p.latest.After(c.latest) {
			c.latest = p.latest
		}
	}
	for _, c := range countries {
		c.DistanceKm = round(c.distanceM/1000, 2)
		c.FirstRunDate = c.first.UTC().Format(dateLayout)
		c.LatestRunDate = c.latest.UTC().Format(dateLayout)
		out.Countries = append(out.Countries, c.CountryPlace)
	}
	sort.Slice(out.Cities, func(i, j int) bool {
		if out.Cities[i].Runs != out.Cities[j].Runs {
			return out.Cities[i].Runs > out.Cities[j].Runs
		}
		return out.Cities[i].City < out.Cities[j].City
	})
	sort.Slice(out.Countries, func(i, j int) bool {
		if out.Countries[i].Runs != out.Countries[j].Runs {
			return out.Countries[i].Runs > out.Countries[j].Runs
		}
		return out.Countries[i].Country < out.Countries[j].Country
	})
	return out, nil
}
