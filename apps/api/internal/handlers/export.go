package handlers

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/activities"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/auth"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/export"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/users"
)

const exportFormat = "runstamp-export-v2"

// ExportHandler streams a zip of everything Runstamp stores about the caller.
type ExportHandler struct {
	Pool  *pgxpool.Pool
	Users *users.Repo
	Log   *slog.Logger
}

// exportFiles documents every entry in the archive; README.txt is built from it.
var exportFiles = []struct{ name, about string }{
	{"README.txt", "This file: what each entry holds, plus any section that failed to export."},
	{"profile.json", "Your account row: every column of the users table, including email, handle, public-profile switch, heart-rate settings, yearly goal, and app preferences."},
	{"activities.json", "Every activity row, one JSON object per line inside an array, with all columns: metrics, splits, notes, the raw source payload, and start_lat/start_lon. Rows with dupe_of set are copies of the same run from a second source."},
	{"activities.csv", "One row per activity with the main summary columns, for spreadsheets."},
	{"streams/<activityId>.json", "Every stored time series for an activity (heart rate, speed, altitude, cadence, power, running dynamics, and latlng as [lat, lon] pairs) at the resolution kept at import."},
	{"activities/<activityId>.gpx", "GPX 1.1 track for each canonical activity; metadata only when the run has no GPS."},
	{"best_efforts.json", "Fastest segment per standard distance within each activity."},
	{"stamps.json", "Stamps you have earned, with catalog name, tier, and category."},
	{"privacy_zones.json", "Your privacy zones: centre and radius."},
	{"connections.json", "Strava connection details (athlete id, scope, connected and refreshed dates) and import status. OAuth tokens are never exported."},
	{"agent_tokens.json", "Personal agent tokens for MCP clients: name, prefix, created and last used. Secrets and hashes are never exported."},
	{"device_tokens.json", "Push-notification registrations for your devices."},
	{"street_coverage.json", "OpenStreetMap way ids each activity covered, used for street coverage."},
}

// exportSections are small per-user tables aggregated to one JSON document in SQL; $1 is the user id.
var exportSections = []struct{ file, query string }{
	{"best_efforts.json", `
SELECT COALESCE(jsonb_agg(to_jsonb(abe) ORDER BY a.started_at, abe.distance_m), '[]'::jsonb)
FROM activity_best_efforts abe JOIN activities a ON a.id = abe.activity_id
WHERE a.user_id = $1`},
	{"stamps.json", `
SELECT COALESCE(jsonb_agg(to_jsonb(se) || jsonb_build_object('name', d.name, 'description', d.description,
  'tier', d.tier, 'category', d.category) ORDER BY se.earned_at), '[]'::jsonb)
FROM stamps_earned se LEFT JOIN stamp_definitions d ON d.id = se.stamp_id
WHERE se.user_id = $1`},
	{"privacy_zones.json", `
SELECT COALESCE(jsonb_agg(to_jsonb(z) ORDER BY z.created_at), '[]'::jsonb)
FROM privacy_zones z WHERE z.user_id = $1`},
	// Columns are listed explicitly so the encrypted tokens can never slip in.
	{"connections.json", `
SELECT jsonb_build_object(
  'strava', (SELECT jsonb_build_object('athlete_id', c.athlete_id, 'scope', c.scope,
      'athlete_firstname', c.athlete_firstname, 'athlete_lastname', c.athlete_lastname,
      'athlete_profile_url', c.athlete_profile_url, 'connected_at', c.created_at,
      'refreshed_at', c.refreshed_at, 'access_token_expires_at', c.expires_at)
    FROM strava_connections c WHERE c.user_id = $1),
  'strava_import', (SELECT to_jsonb(i) FROM strava_imports i WHERE i.user_id = $1))`},
	{"agent_tokens.json", `
SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'prefix', t.token_prefix,
  'created_at', t.created_at, 'last_used_at', t.last_used_at) ORDER BY t.created_at), '[]'::jsonb)
FROM mcp_tokens t WHERE t.user_id = $1`},
	{"device_tokens.json", `
SELECT COALESCE(jsonb_agg(to_jsonb(d) ORDER BY d.created_at), '[]'::jsonb)
FROM device_tokens d WHERE d.user_id = $1`},
	{"street_coverage.json", `
SELECT COALESCE(jsonb_agg(jsonb_build_object('activity_id', x.activity_id, 'osm_way_ids', x.ways) ORDER BY x.activity_id), '[]'::jsonb)
FROM (SELECT acw.activity_id, array_agg(acw.way_id ORDER BY acw.way_id) AS ways
      FROM activity_covered_ways acw JOIN activities a ON a.id = acw.activity_id
      WHERE a.user_id = $1 GROUP BY acw.activity_id) x`},
}

type exportActivity struct {
	id, source, externalID, sport                string
	startedAt                                    time.Time
	title, category, city, country, dupeOf       *string
	distanceM                                    float64
	elapsedSec                                   int
	movingSec, avgHR, maxHR, calories            *int
	pace, gap, elevation, cadence, power, vo2max *float64
}

// exporter lists section failures in README.txt because the response has already started.
type exporter struct {
	ctx    context.Context
	pool   *pgxpool.Pool
	zw     *zip.Writer
	userID string
	at     time.Time
	log    *slog.Logger
	errs   []string
}

func (e *exporter) fail(section string, err error) {
	e.log.Error("export: section failed", "section", section, "user_id", e.userID, "err", err)
	e.errs = append(e.errs, fmt.Sprintf("%s: %v", section, err))
}

// create stamps each entry with the export time; zip.Writer.Create leaves 1980.
func (e *exporter) create(name string) (io.Writer, error) {
	return e.zw.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Deflate, Modified: e.at})
}

func (e *exporter) writeFile(name string, body []byte) error {
	f, err := e.create(name)
	if err != nil {
		return err
	}
	_, err = f.Write(body)
	return err
}

func (e *exporter) writeIndentedJSON(name string, raw []byte) error {
	var buf bytes.Buffer
	if err := json.Indent(&buf, raw, "", "  "); err != nil {
		return err
	}
	buf.WriteByte('\n')
	return e.writeFile(name, buf.Bytes())
}

// ZipExport streams the archive; only activity summaries for the CSV and GPX stay in memory.
func (h *ExportHandler) ZipExport(w http.ResponseWriter, r *http.Request) {
	vt, ok := auth.FromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "missing authentication")
		return
	}
	user, err := h.Users.FindByFirebaseUID(r.Context(), vt.UID)
	if err != nil || user == nil {
		writeError(w, http.StatusNotFound, "user not provisioned")
		return
	}
	var profile []byte
	if err := h.Pool.QueryRow(r.Context(), `SELECT to_jsonb(u) FROM users u WHERE u.id = $1`, user.ID).Scan(&profile); err != nil {
		h.Log.Error("export: read profile", "err", err, "user_id", user.ID)
		writeError(w, http.StatusInternalServerError, "failed to read profile")
		return
	}

	exportedAt := time.Now().UTC()
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="runstamp-export-%s.zip"`, exportedAt.Format("2006-01-02")))
	w.WriteHeader(http.StatusOK)
	if err := h.writeArchive(r.Context(), w, user.ID, profile, exportedAt); err != nil {
		h.Log.Error("export: finish archive", "err", err, "user_id", user.ID)
	}
}

func (h *ExportHandler) writeArchive(ctx context.Context, w io.Writer, userID string, profile []byte, exportedAt time.Time) error {
	zw := zip.NewWriter(w)
	e := &exporter{ctx: ctx, pool: h.Pool, zw: zw, userID: userID, at: exportedAt, log: h.Log}

	if err := e.writeIndentedJSON("profile.json", profile); err != nil {
		e.fail("profile.json", err)
	}
	acts, err := e.writeActivitiesJSON()
	if err != nil {
		e.fail("activities.json", err)
	}
	if err := e.writeActivitiesCSV(acts); err != nil {
		e.fail("activities.csv", err)
	}
	if err := e.writeStreamsAndGPX(acts); err != nil {
		e.fail("streams and gpx", err)
	}
	for _, s := range exportSections {
		var doc []byte
		if err := h.Pool.QueryRow(ctx, s.query, userID).Scan(&doc); err != nil {
			e.fail(s.file, err)
			continue
		}
		if err := e.writeIndentedJSON(s.file, doc); err != nil {
			e.fail(s.file, err)
		}
	}
	if err := e.writeFile("README.txt", buildExportReadme(userID, exportedAt, e.errs)); err != nil {
		return err
	}
	return zw.Close()
}

func buildExportReadme(userID string, exportedAt time.Time, errs []string) []byte {
	var b strings.Builder
	fmt.Fprintf(&b, "Runstamp data export\n\nFormat:   %s\nExported: %s\nUser id:  %s\n\nFiles\n\n", exportFormat, exportedAt.Format(time.RFC3339), userID)
	for _, f := range exportFiles {
		fmt.Fprintf(&b, "  %s\n      %s\n", f.name, f.about)
	}
	b.WriteString("\nConventions\n\n" +
		"  JSON keys are database column names. Times are ISO 8601 in UTC. Distances are\n" +
		"  metres and durations seconds unless a key says otherwise. Coordinates are\n" +
		"  WGS84 degrees.\n\nErrors\n\n")
	if len(errs) == 0 {
		b.WriteString("  none\n")
	}
	for _, e := range errs {
		fmt.Fprintf(&b, "  %s\n", e)
	}
	return []byte(b.String())
}

// writeActivitiesJSON returns the summaries the later sections need.
func (e *exporter) writeActivitiesJSON() ([]exportActivity, error) {
	rows, err := e.pool.Query(e.ctx, `
SELECT (to_jsonb(a) - 'location_start') || jsonb_build_object(
         'start_lat', ST_Y(a.location_start::geometry), 'start_lon', ST_X(a.location_start::geometry)),
       a.id, a.source, a.external_id, a.sport, a.started_at, a.title, a.category_label,
       a.location_city, a.location_country, a.dupe_of, a.distance_m, a.elapsed_seconds,
       a.moving_seconds, a.avg_hr, a.max_hr, a.calories, a.avg_pace_s_per_km, a.gap_seconds_per_km,
       a.elevation_gain_m, a.cadence_spm, a.running_power_w, a.vo2max_ml_kg_min
FROM activities a
WHERE a.user_id = $1
ORDER BY a.started_at`, e.userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	f, err := e.create("activities.json")
	if err != nil {
		return nil, err
	}
	var acts []exportActivity
	if _, err := io.WriteString(f, "["); err != nil {
		return nil, err
	}
	for rows.Next() {
		var row []byte
		var a exportActivity
		if err := rows.Scan(&row, &a.id, &a.source, &a.externalID, &a.sport, &a.startedAt, &a.title, &a.category,
			&a.city, &a.country, &a.dupeOf, &a.distanceM, &a.elapsedSec,
			&a.movingSec, &a.avgHR, &a.maxHR, &a.calories, &a.pace, &a.gap,
			&a.elevation, &a.cadence, &a.power, &a.vo2max); err != nil {
			return acts, err
		}
		sep := ",\n"
		if len(acts) == 0 {
			sep = "\n"
		}
		if _, err := io.WriteString(f, sep); err != nil {
			return acts, err
		}
		if _, err := f.Write(row); err != nil {
			return acts, err
		}
		acts = append(acts, a)
	}
	if err := rows.Err(); err != nil {
		return acts, err
	}
	_, err = io.WriteString(f, "\n]\n")
	return acts, err
}

var activitiesCSVHeader = []string{
	"id", "started_at_utc", "source", "external_id", "sport", "title", "category", "distance_km",
	"elapsed_seconds", "moving_seconds", "avg_pace_s_per_km", "gap_s_per_km", "avg_hr", "max_hr",
	"elevation_gain_m", "calories", "cadence_spm", "running_power_w", "vo2max_ml_kg_min",
	"city", "country", "duplicate_of",
}

func csvString(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func csvInt(v *int) string {
	if v == nil {
		return ""
	}
	return strconv.Itoa(*v)
}

func csvFloat(v *float64) string {
	if v == nil {
		return ""
	}
	return strconv.FormatFloat(*v, 'f', -1, 64)
}

func activityCSVRecord(a exportActivity) []string {
	return []string{
		a.id, a.startedAt.UTC().Format(time.RFC3339), a.source, a.externalID, a.sport,
		csvString(a.title), csvString(a.category), strconv.FormatFloat(a.distanceM/1000, 'f', 3, 64),
		strconv.Itoa(a.elapsedSec), csvInt(a.movingSec), csvFloat(a.pace), csvFloat(a.gap),
		csvInt(a.avgHR), csvInt(a.maxHR), csvFloat(a.elevation), csvInt(a.calories),
		csvFloat(a.cadence), csvFloat(a.power), csvFloat(a.vo2max),
		csvString(a.city), csvString(a.country), csvString(a.dupeOf),
	}
}

func (e *exporter) writeActivitiesCSV(acts []exportActivity) error {
	f, err := e.create("activities.csv")
	if err != nil {
		return err
	}
	cw := csv.NewWriter(f)
	if err := cw.Write(activitiesCSVHeader); err != nil {
		return err
	}
	for _, a := range acts {
		if err := cw.Write(activityCSVRecord(a)); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}

// writeStreamsAndGPX reads streams once, ordered by activity, writing each group as it completes.
func (e *exporter) writeStreamsAndGPX(acts []exportActivity) error {
	canonical := make(map[string]exportActivity, len(acts))
	for _, a := range acts {
		if a.dupeOf == nil {
			canonical[a.id] = a
		}
	}
	rows, err := e.pool.Query(e.ctx, `
SELECT s.activity_id, s.type, s.data
FROM activity_streams s JOIN activities a ON a.id = s.activity_id
WHERE a.user_id = $1
ORDER BY s.activity_id, s.type`, e.userID)
	if err != nil {
		return err
	}
	defer rows.Close()

	var currentID string
	var group []activities.Stream
	flush := func() {
		if currentID == "" {
			return
		}
		if err := e.writeStreamsFile(currentID, group); err != nil {
			e.fail("streams/"+currentID+".json", err)
		}
		if a, ok := canonical[currentID]; ok {
			if err := e.writeGPX(a, group); err != nil {
				e.fail("activities/"+currentID+".gpx", err)
			}
			delete(canonical, currentID)
		}
	}
	for rows.Next() {
		var id string
		var s activities.Stream
		var data []byte
		if err := rows.Scan(&id, &s.Type, &data); err != nil {
			return err
		}
		s.Data = data
		if id != currentID {
			flush()
			currentID, group = id, nil
		}
		group = append(group, s)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	flush()
	// Canonical activities without streams still get a metadata-only GPX.
	for _, a := range acts {
		if _, ok := canonical[a.id]; ok {
			if err := e.writeGPX(a, nil); err != nil {
				e.fail("activities/"+a.id+".gpx", err)
			}
		}
	}
	return nil
}

func (e *exporter) writeStreamsFile(activityID string, streams []activities.Stream) error {
	byType := make(map[string]json.RawMessage, len(streams))
	for _, s := range streams {
		byType[s.Type] = s.Data
	}
	body, err := json.Marshal(struct {
		ActivityID string                     `json:"activity_id"`
		Streams    map[string]json.RawMessage `json:"streams"`
	}{activityID, byType})
	if err != nil {
		return err
	}
	return e.writeFile("streams/"+activityID+".json", body)
}

func (e *exporter) writeGPX(a exportActivity, streams []activities.Stream) error {
	set := export.StreamSet{}
	for _, s := range streams {
		switch s.Type {
		case "latlng":
			set.Latlng = export.ParseLatlngStream(s.Data)
		case "heartrate":
			set.Heartrate = export.ParseNumericStream(s.Data)
		case "altitude":
			set.Altitude = export.ParseNumericStream(s.Data)
		case "cadence":
			set.Cadence = export.ParseNumericStream(s.Data)
		case "speed":
			set.Speed = export.ParseNumericStream(s.Data)
		}
	}
	ea := export.Activity{
		ID:              a.id,
		Title:           csvString(a.title),
		Source:          a.source,
		StartedAt:       a.startedAt,
		ElapsedSec:      a.elapsedSec,
		DistanceM:       a.distanceM,
		AvgHR:           a.avgHR,
		LocationCity:    a.city,
		LocationCountry: a.country,
	}
	if a.elevation != nil {
		ea.ElevGainM = *a.elevation
	}
	body, err := export.BuildGPX(ea, set)
	if err != nil {
		return err
	}
	return e.writeFile("activities/"+a.id+".gpx", body)
}
