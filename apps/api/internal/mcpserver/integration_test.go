package mcpserver

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/mcptokens"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/stamps"
)

const (
	aliceActivity = "00000000-0000-0000-0000-0000000a11ce"
	aliceDupe     = "00000000-0000-0000-0000-0000000a11cf"
	bobActivity   = "00000000-0000-0000-0000-000000000b0b"
)

type fixture struct {
	url                  string
	aliceToken, bobToken string
}

func testPool(t *testing.T) *pgxpool.Pool {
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

func mustExec(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("seed %q: %v", sql, err)
	}
}

func seedUser(t *testing.T, pool *pgxpool.Pool, firebaseUID string) string {
	t.Helper()
	ctx := context.Background()
	_, _ = pool.Exec(ctx, `DELETE FROM users WHERE firebase_uid = $1`, firebaseUID)
	var id string
	if err := pool.QueryRow(ctx, `INSERT INTO users (firebase_uid, display_name, hr_max) VALUES ($1, $1, 190) RETURNING id`, firebaseUID).Scan(&id); err != nil {
		t.Fatalf("seed user: %v", err)
	}
	t.Cleanup(func() { _, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, id) })
	return id
}

func setup(t *testing.T) fixture {
	pool := testPool(t)
	// The server syncs the catalog at boot; stamps_earned rows need it present.
	if err := stamps.Sync(context.Background(), pool); err != nil {
		t.Fatalf("sync stamp catalog: %v", err)
	}
	alice := seedUser(t, pool, "mcpserver-test-alice")
	bob := seedUser(t, pool, "mcpserver-test-bob")

	mustExec(t, pool, `
INSERT INTO activities (id, user_id, source, external_id, started_at, elapsed_seconds, moving_seconds, distance_m,
  elevation_gain_m, avg_hr, max_hr, location_start, location_city, location_country, raw, splits, has_streams)
VALUES ($1, $2, 'strava', 'mcp-a1', '2026-03-01T01:00:00Z', 3100, 3000, 10000, 42, 150, 172,
  ST_SetSRID(ST_MakePoint(78.486671, 17.385044), 4326)::geography, 'Hyderabad', 'India',
  '{"start_latlng":[17.385044,78.486671],"map":{"summary_polyline":"abc"}}',
  '[{"index":1,"distanceM":1000,"durationSec":300,"avgHr":148}]', true)`, aliceActivity, alice)
	mustExec(t, pool, `
INSERT INTO activities (id, user_id, source, external_id, started_at, elapsed_seconds, distance_m, dupe_of)
VALUES ($1, $2, 'apple_health', 'mcp-a1-dupe', '2026-03-01T01:00:10Z', 3100, 10020, $3)`, aliceDupe, alice, aliceActivity)
	mustExec(t, pool, `
INSERT INTO activities (id, user_id, source, external_id, started_at, elapsed_seconds, distance_m, location_city)
VALUES ($1, $2, 'manual', 'mcp-b1', '2026-03-02T01:00:00Z', 1800, 5000, 'Bengaluru')`, bobActivity, bob)
	mustExec(t, pool, `INSERT INTO activity_streams (activity_id, type, data) VALUES
  ($1, 'latlng', '[[17.385044,78.486671],[17.385144,78.486771]]'),
  ($1, 'heartrate', '[140,150,160,170]'),
  ($1, 'speed', '{"tStart":1772326800000,"dtSec":1000,"values":[3.2,3.4,3.3,3.5]}')`, aliceActivity)
	mustExec(t, pool, `INSERT INTO activity_best_efforts (activity_id, distance_m, time_seconds) VALUES ($1, 5000, 1500), ($1, 1000, 290)`, aliceActivity)
	mustExec(t, pool, `INSERT INTO stamps_earned (user_id, stamp_id, activity_id) VALUES ($1, 'first_5k', $2)`, alice, aliceActivity)

	tokens := mcptokens.NewRepo(pool)
	_, aliceToken, err := tokens.Create(context.Background(), alice, "test")
	if err != nil {
		t.Fatal(err)
	}
	_, bobToken, err := tokens.Create(context.Background(), bob, "test")
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(Handler(pool, tokens, "", slog.New(slog.NewTextHandler(io.Discard, nil))))
	t.Cleanup(srv.Close)
	return fixture{url: srv.URL, aliceToken: aliceToken, bobToken: bobToken}
}

type bearer struct{ token string }

func (b bearer) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+b.token)
	return http.DefaultTransport.RoundTrip(r)
}

func connect(t *testing.T, url, token string) *mcp.ClientSession {
	t.Helper()
	client := mcp.NewClient(&mcp.Implementation{Name: "runstamp-test", Version: "0"}, nil)
	cs, err := client.Connect(context.Background(), &mcp.StreamableClientTransport{
		Endpoint:             url,
		HTTPClient:           &http.Client{Transport: bearer{token}},
		DisableStandaloneSSE: true,
		MaxRetries:           -1,
	}, nil)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(func() { _ = cs.Close() })
	return cs
}

// call runs a tool and decodes its structured output into out, failing on a tool error.
func call(t *testing.T, cs *mcp.ClientSession, name string, args map[string]any, out any) {
	t.Helper()
	res, err := cs.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	if res.IsError {
		t.Fatalf("%s returned a tool error: %s", name, toolText(res))
	}
	body, _ := json.Marshal(res.StructuredContent)
	if err := json.Unmarshal(body, out); err != nil {
		t.Fatalf("%s: decode %s: %v", name, body, err)
	}
}

func toolText(res *mcp.CallToolResult) string {
	var parts []string
	for _, c := range res.Content {
		if tc, ok := c.(*mcp.TextContent); ok {
			parts = append(parts, tc.Text)
		}
	}
	return strings.Join(parts, " ")
}

func TestUnknownTokenIsRejected(t *testing.T) {
	f := setup(t)
	for _, auth := range []string{"", "Bearer rsk_nope", "Bearer " + f.aliceToken + "x"} {
		req, _ := http.NewRequest(http.MethodPost, f.url, strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		if auth != "" {
			req.Header.Set("Authorization", auth)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("Authorization %q: status %d; want 401", auth, resp.StatusCode)
		}
	}
}

func TestToolsAreListedReadOnly(t *testing.T) {
	f := setup(t)
	res, err := connect(t, f.url, f.aliceToken).ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{"get_profile": true, "list_activities": true, "get_activity": true, "get_activity_streams": true,
		"get_training_summary": true, "get_personal_records": true, "list_stamps": true, "list_places": true}
	if len(res.Tools) != len(want) {
		t.Fatalf("got %d tools; want %d", len(res.Tools), len(want))
	}
	for _, tool := range res.Tools {
		if !want[tool.Name] || tool.Annotations == nil || !tool.Annotations.ReadOnlyHint {
			t.Errorf("tool %q: unexpected or not marked read-only", tool.Name)
		}
	}
}

func TestOneUserCannotReadAnothersActivity(t *testing.T) {
	f := setup(t)
	bob := connect(t, f.url, f.bobToken)
	for _, name := range []string{"get_activity", "get_activity_streams"} {
		res, err := bob.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: map[string]any{"id": aliceActivity}})
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if !res.IsError || !strings.Contains(toolText(res), "activity not found") {
			t.Errorf("%s on another user's activity: isError=%v text=%q; want activity not found", name, res.IsError, toolText(res))
		}
	}
	var list ListActivitiesOutput
	call(t, bob, "list_activities", nil, &list)
	if list.Total != 1 || len(list.Activities) != 1 || list.Activities[0].ID != bobActivity {
		t.Errorf("bob's list = %+v; want only his own activity", list)
	}
}

func TestActivityOutputsCarryNoCoordinates(t *testing.T) {
	f := setup(t)
	alice := connect(t, f.url, f.aliceToken)

	var detail ActivityDetail
	call(t, alice, "get_activity", map[string]any{"id": aliceActivity}, &detail)
	if detail.City == nil || *detail.City != "Hyderabad" || len(detail.Splits) != 1 || len(detail.BestEfforts) != 2 {
		t.Fatalf("detail = %+v; want city, one split, two best efforts", detail)
	}
	assertNoCoordinates(t, "get_activity", detail)

	var streams StreamsOutput
	call(t, alice, "get_activity_streams", map[string]any{"id": aliceActivity}, &streams)
	names := map[string]bool{}
	for _, s := range streams.Series {
		names[s.Name] = true
	}
	if !names["heartrate"] || !names["speed"] || !names["pace"] || names["latlng"] {
		t.Fatalf("series = %v; want heartrate, speed, pace and never latlng", names)
	}
	assertNoCoordinates(t, "get_activity_streams", streams)
}

func TestToolsReadOwnCanonicalData(t *testing.T) {
	f := setup(t)
	alice := connect(t, f.url, f.aliceToken)

	var list ListActivitiesOutput
	call(t, alice, "list_activities", map[string]any{"from": "2026-03-01", "to": "2026-03-01"}, &list)
	if list.Total != 1 || list.Activities[0].ID != aliceActivity || *list.Activities[0].PaceSecPerKm != 300 {
		t.Errorf("list = %+v; want the canonical run only (dupe hidden) at 300 s/km", list)
	}

	var profile ProfileOutput
	call(t, alice, "get_profile", nil, &profile)
	if profile.RunCount != 1 || profile.DistanceKm != 10 || *profile.HRMaxBpm != 190 {
		t.Errorf("profile = %+v; want 1 run, 10 km, hr max 190", profile)
	}

	var prs PersonalRecordsOutput
	call(t, alice, "get_personal_records", nil, &prs)
	if len(prs.Records) != 2 || prs.Records[0].Label != "1K" || prs.Records[1].TimeSeconds != 1500 {
		t.Errorf("records = %+v; want 1K then 5K in 1500 s", prs)
	}

	var summary TrainingSummaryOutput
	call(t, alice, "get_training_summary", map[string]any{"from": "2026-01-01", "to": "2026-03-31", "groupBy": "month"}, &summary)
	if len(summary.Buckets) != 1 || summary.Buckets[0].PeriodStart != "2026-03-01" || summary.Buckets[0].Runs != 1 {
		t.Errorf("summary = %+v; want one March bucket with one run", summary)
	}

	var stamps StampsOutput
	call(t, alice, "list_stamps", nil, &stamps)
	if len(stamps.Stamps) != 1 || stamps.Stamps[0].Name != "First 5K" {
		t.Errorf("stamps = %+v; want First 5K", stamps)
	}

	var places PlacesOutput
	call(t, alice, "list_places", nil, &places)
	if len(places.Cities) != 1 || places.Cities[0].City != "Hyderabad" || len(places.Countries) != 1 || places.Countries[0].Cities != 1 {
		t.Errorf("places = %+v; want Hyderabad, India", places)
	}
}
