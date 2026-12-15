package handlers

import (
	"archive/zip"
	"bytes"
	"context"
	"io"
	"log/slog"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/mcptokens"
)

func TestExportReadmeListsEveryFileAndErrors(t *testing.T) {
	readme := string(buildExportReadme("u1", time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC), []string{"stamps.json: boom"}))
	for _, f := range exportFiles {
		if !strings.Contains(readme, f.name) {
			t.Errorf("README does not list %s", f.name)
		}
	}
	if !strings.Contains(readme, exportFormat) || !strings.Contains(readme, "stamps.json: boom") {
		t.Errorf("README missing format or error entry:\n%s", readme)
	}
	for _, s := range exportSections {
		if !strings.Contains(readme, s.file) {
			t.Errorf("section %s is exported but not described in README", s.file)
		}
	}
}

func TestActivityCSVRecordMatchesHeader(t *testing.T) {
	title := "Morning, \"easy\""
	rec := activityCSVRecord(exportActivity{id: "a1", title: &title, distanceM: 10000, elapsedSec: 3000, startedAt: time.Date(2026, 3, 1, 1, 0, 0, 0, time.UTC)})
	if len(rec) != len(activitiesCSVHeader) {
		t.Fatalf("record has %d fields; header has %d", len(rec), len(activitiesCSVHeader))
	}
	if rec[1] != "2026-03-01T01:00:00Z" || rec[5] != title || rec[7] != "10.000" || rec[9] != "" {
		t.Fatalf("record = %q", rec)
	}
}

func exportTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	u := os.Getenv("DATABASE_URL_TEST")
	if u == "" {
		t.Skip("set DATABASE_URL_TEST to run integration tests")
	}
	p, err := pgxpool.New(context.Background(), u)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(p.Close)
	return p
}

func TestExportArchiveIsCompleteAndHoldsNoSecrets(t *testing.T) {
	pool := exportTestPool(t)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("seed %q: %v", sql, err)
		}
	}
	_, _ = pool.Exec(ctx, `DELETE FROM users WHERE firebase_uid = 'export-test'`)
	var userID string
	if err := pool.QueryRow(ctx, `INSERT INTO users (firebase_uid, email, handle) VALUES ('export-test', 'runner@example.com', 'exporter') RETURNING id`).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, userID) })
	var actID string
	if err := pool.QueryRow(ctx, `
INSERT INTO activities (user_id, source, external_id, started_at, elapsed_seconds, distance_m, location_start, raw, splits)
VALUES ($1, 'strava', 'export-1', '2026-03-01T01:00:00Z', 3000, 10000,
  ST_SetSRID(ST_MakePoint(78.486671, 17.385044), 4326)::geography, '{"name":"raw run"}', '[{"index":1}]')
RETURNING id`, userID).Scan(&actID); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO activity_streams (activity_id, type, data) VALUES ($1, 'latlng', '[[17.385044,78.486671]]'), ($1, 'heartrate', '[150]')`, actID)
	exec(`INSERT INTO strava_connections (user_id, athlete_id, access_token_enc, refresh_token_enc, expires_at)
VALUES ($1, 4242, 'SEALED-ACCESS', 'SEALED-REFRESH', now())`, userID)
	if _, _, err := mcptokens.NewRepo(pool).Create(ctx, userID, "Cursor"); err != nil {
		t.Fatal(err)
	}

	h := &ExportHandler{Pool: pool, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	var profile []byte
	if err := pool.QueryRow(ctx, `SELECT to_jsonb(u) FROM users u WHERE u.id = $1`, userID).Scan(&profile); err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	if err := h.writeArchive(ctx, &buf, userID, profile, time.Now()); err != nil {
		t.Fatal(err)
	}
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatal(err)
	}
	files := map[string]string{}
	for _, f := range zr.File {
		if f.Modified.Year() < 2000 {
			t.Errorf("%s modified %v; want the export time", f.Name, f.Modified)
		}
		rc, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(rc)
		_ = rc.Close()
		files[f.Name] = string(body)
	}

	want := map[string][]string{
		"README.txt":                   {"Errors\n\n  none"},
		"profile.json":                 {"runner@example.com", `"handle": "exporter"`, "profile_public"},
		"activities.json":              {`"raw": {"name": "raw run"}`, `"splits": [{"index": 1}]`, `"start_lat": 17.385044`},
		"activities.csv":               {"id,started_at_utc", actID},
		"streams/" + actID + ".json":   {`"latlng":[[17.385044,78.486671]]`, `"heartrate":[150]`},
		"activities/" + actID + ".gpx": {`lat="17.385044"`},
		"connections.json":             {`"athlete_id": 4242`},
		"agent_tokens.json":            {`"name": "Cursor"`, `"prefix": "rsk_`},
	}
	for _, s := range exportSections {
		if _, ok := want[s.file]; !ok {
			want[s.file] = nil
		}
	}
	for name, needles := range want {
		body, ok := files[name]
		if !ok {
			t.Errorf("archive lacks %s", name)
			continue
		}
		for _, n := range needles {
			if !strings.Contains(body, n) {
				t.Errorf("%s lacks %q:\n%s", name, n, body)
			}
		}
	}
	for name, body := range files {
		for _, secret := range []string{"SEALED-ACCESS", "SEALED-REFRESH", "token_hash", "access_token_enc"} {
			if strings.Contains(body, secret) {
				t.Errorf("%s leaks %q", name, secret)
			}
		}
	}
}
