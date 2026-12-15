package mcpserver

import (
	"testing"
	"time"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/export"
)

func valueAt(t *testing.T, vals []*float64, i int) float64 {
	t.Helper()
	if vals[i] == nil {
		t.Fatalf("bucket %d is nil", i)
	}
	return *vals[i]
}

func TestDownsampleAveragesEvenlySpacedSamples(t *testing.T) {
	values := make([]float64, 601)
	for i := range values {
		values[i] = float64(i)
	}
	series := []timedSeries{{stepSec: 1, values: values}}

	grid, out := downsample(series, 600, 60)

	if len(grid) != 60 || grid[0] != 5 || grid[59] != 595 {
		t.Fatalf("grid len %d first %v last %v; want 60 buckets centred 5..595", len(grid), grid[0], grid[59])
	}
	if got := valueAt(t, out[0], 0); got != 4.5 {
		t.Fatalf("bucket 0 mean = %v; want 4.5 (samples 0..9)", got)
	}
	if got := valueAt(t, out[0], 59); got != 595 {
		t.Fatalf("last bucket mean = %v; want 595 (samples 590..600)", got)
	}
}

func TestDownsampleUsesExplicitOffsetsAndLeavesGapsNil(t *testing.T) {
	// Ten samples every 5 s starting 100 s in: only the 100..150 s window has data.
	series := []timedSeries{{offsetSec: 100, stepSec: 5, values: []float64{1, 1, 1, 1, 1, 3, 3, 3, 3, 3}}}

	grid, out := downsample(series, 300, 6)

	if len(grid) != 6 {
		t.Fatalf("grid len %d; want 6", len(grid))
	}
	for _, i := range []int{0, 3, 4, 5} {
		if out[0][i] != nil {
			t.Fatalf("bucket %d = %v; want nil (no samples there)", i, *out[0][i])
		}
	}
	if valueAt(t, out[0], 2) != 2 {
		t.Fatalf("bucket 2 = %v; want 2 (samples at 100..145 s)", *out[0][2])
	}
}

func TestDownsampleNeverExceedsSampleCount(t *testing.T) {
	grid, _ := downsample([]timedSeries{{stepSec: 10, values: []float64{1, 2, 3}}}, 20, 300)
	if len(grid) != 3 {
		t.Fatalf("grid len %d; want 3 (no more buckets than samples)", len(grid))
	}
}

func TestBuildStreamsDerivesPaceAndIgnoresUnlistedTypes(t *testing.T) {
	start := time.Date(2026, 3, 1, 6, 0, 0, 0, time.UTC)
	stored := map[string]*export.NumericStream{
		"speed":  {Values: []float64{4, 4, 0.1, 0.1}},
		"latlng": {Values: []float64{17.385, 78.4867}},
	}

	out := buildStreams("act-1", stored, start, 30, 4)

	if len(out.Series) != 2 || out.Series[0].Name != "speed" || out.Series[1].Name != "pace" {
		t.Fatalf("series = %+v; want speed then pace only", out.Series)
	}
	pace := out.Series[1].Values
	if valueAt(t, pace, 0) != 250 || pace[3] != nil {
		t.Fatalf("pace = %v, %v; want 250 s/km at 4 m/s and nil when standing", *pace[0], pace[3])
	}
}

func TestParseDateRange(t *testing.T) {
	r, err := parseDateRange("2026-01-01", "2026-01-31")
	if err != nil {
		t.Fatal(err)
	}
	if !r.from.Equal(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)) || !r.to.Equal(time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC)) {
		t.Fatalf("range = %v..%v; want 2026-01-01..2026-02-01 (to inclusive)", r.from, r.to)
	}
	for _, c := range [][2]string{{"2026-02-01", "2026-01-01"}, {"01/02/2026", ""}, {"", "yesterday"}} {
		if _, err := parseDateRange(c[0], c[1]); err == nil {
			t.Errorf("parseDateRange(%q, %q) succeeded; want error", c[0], c[1])
		}
	}
}

func TestParseSplits(t *testing.T) {
	got := parseSplits([]byte(`[{"index":1,"distanceM":1000,"durationSec":300,"avgHr":150}]`))
	if len(got) != 1 || got[0].PaceSecPerKm == nil || *got[0].PaceSecPerKm != 300 || *got[0].AvgHrBpm != 150 {
		t.Fatalf("splits = %+v; want one 1 km split at 300 s/km and 150 bpm", got)
	}
	if got := parseSplits([]byte(`{"not":"a list"}`)); len(got) != 0 {
		t.Fatalf("splits = %+v; want none for an unrecognised shape", got)
	}
}
