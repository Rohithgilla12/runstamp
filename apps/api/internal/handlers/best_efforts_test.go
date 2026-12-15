package handlers

import (
	"encoding/json"
	"testing"
	"time"
)

func TestToHistoryEntries(t *testing.T) {
	ist := time.FixedZone("IST", 5*3600+30*60)
	city, country := "Hyderabad", "India"
	rows := []bestEffortHistoryRow{
		{activityID: "a1", distanceM: 5000, timeSeconds: 1500, startedAt: time.Date(2026, 3, 4, 6, 42, 0, 0, ist), city: &city, country: &country},
		{activityID: "a2", distanceM: 21097, timeSeconds: 6900, startedAt: time.Date(2026, 4, 1, 1, 0, 0, 0, time.UTC)},
	}

	body, err := json.Marshal(bestEffortHistoryResponse{Efforts: toHistoryEntries(rows)})
	if err != nil {
		t.Fatal(err)
	}
	want := `{"efforts":[` +
		`{"distanceM":5000,"label":"5K","timeSeconds":1500,"achievedAt":"2026-03-04T01:12:00Z","activityId":"a1","city":"Hyderabad","country":"India"},` +
		`{"distanceM":21097,"label":"Half marathon","timeSeconds":6900,"achievedAt":"2026-04-01T01:00:00Z","activityId":"a2","city":"","country":""}` +
		`]}`
	if string(body) != want {
		t.Fatalf("body =\n%s\nwant\n%s", body, want)
	}
}

func TestToHistoryEntriesEmptyIsJSONArray(t *testing.T) {
	body, err := json.Marshal(bestEffortHistoryResponse{Efforts: toHistoryEntries(nil)})
	if err != nil {
		t.Fatal(err)
	}
	if string(body) != `{"efforts":[]}` {
		t.Fatalf("body = %s; want {\"efforts\":[]}", body)
	}
}

func TestToHistoryEntriesDropsZeroAndImplausibleEfforts(t *testing.T) {
	rows := []bestEffortHistoryRow{
		{activityID: "bad-zero", distanceM: 5000, timeSeconds: 0, startedAt: time.Date(2024, 9, 16, 0, 0, 0, 0, time.UTC)},
		{activityID: "bad-fast", distanceM: 5000, timeSeconds: 120, startedAt: time.Date(2024, 9, 17, 0, 0, 0, 0, time.UTC)},
		{activityID: "good", distanceM: 5000, timeSeconds: 1431, startedAt: time.Date(2025, 1, 5, 0, 0, 0, 0, time.UTC)},
	}
	got := toHistoryEntries(rows)
	if len(got) != 1 || got[0].ActivityID != "good" {
		t.Fatalf("got %+v; want only activity good", got)
	}
}
