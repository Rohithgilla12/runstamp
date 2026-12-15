package mcpserver

import (
	"math"
	"time"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/export"
)

// streamChannels is the MCP stream allowlist; latlng is deliberately absent.
var streamChannels = []struct {
	storedType, unit string
}{
	{"heartrate", "bpm"},
	{"speed", "m/s"},
	{"altitude", "m"},
	{"cadence", "source-dependent: Strava reports one-foot rpm (double it for steps/min), Apple Health steps/min"},
	{"power", "W"},
	{"vertical_oscillation", "cm"},
	{"ground_contact_time", "ms"},
	{"stride_length", "m"},
}

func streamTypes() []string {
	out := make([]string, len(streamChannels))
	for i, c := range streamChannels {
		out[i] = c.storedType
	}
	return out
}

// timedSeries places each value at offsetSec + i*stepSec seconds after start.
type timedSeries struct {
	offsetSec, stepSec float64
	values             []float64
}

// toTimed keeps Apple Health's own start and spacing; Strava arrays spread evenly, as in the GPX export.
func toTimed(ns *export.NumericStream, startedAt time.Time, durationSec float64) timedSeries {
	if ns.DtSec > 0 {
		return timedSeries{
			offsetSec: (ns.TStartMs - float64(startedAt.UnixMilli())) / 1000,
			stepSec:   ns.DtSec,
			values:    ns.Values,
		}
	}
	step := 0.0
	if len(ns.Values) > 1 {
		step = durationSec / float64(len(ns.Values)-1)
	}
	return timedSeries{stepSec: step, values: ns.Values}
}

// downsample averages into at most maxPoints equal time buckets; empty ones are nil, stray samples clamp to the ends.
func downsample(series []timedSeries, durationSec float64, maxPoints int) ([]float64, [][]*float64) {
	longest := 0
	for _, s := range series {
		longest = max(longest, len(s.values))
	}
	n := min(maxPoints, longest)
	if n == 0 || durationSec <= 0 {
		return []float64{}, make([][]*float64, len(series))
	}
	width := durationSec / float64(n)
	grid := make([]float64, n)
	for i := range grid {
		grid[i] = round((float64(i)+0.5)*width, 1)
	}
	out := make([][]*float64, len(series))
	sums := make([]float64, n)
	counts := make([]int, n)
	for si, s := range series {
		clear(sums)
		clear(counts)
		for k, v := range s.values {
			if math.IsNaN(v) || math.IsInf(v, 0) {
				continue
			}
			b := int((s.offsetSec + float64(k)*s.stepSec) / width)
			b = min(max(b, 0), n-1)
			sums[b] += v
			counts[b]++
		}
		vals := make([]*float64, n)
		for b := range vals {
			if counts[b] > 0 {
				v := round(sums[b]/float64(counts[b]), 2)
				vals[b] = &v
			}
		}
		out[si] = vals
	}
	return grid, out
}

// minPaceSpeed keeps standing still from turning into absurd paces.
const minPaceSpeed = 0.5

func buildStreams(id string, stored map[string]*export.NumericStream, startedAt time.Time, elapsedSec float64, maxPoints int) StreamsOutput {
	var series []timedSeries
	var present []int
	for i, c := range streamChannels {
		if ns, ok := stored[c.storedType]; ok {
			series = append(series, toTimed(ns, startedAt, elapsedSec))
			present = append(present, i)
		}
	}
	grid, values := downsample(series, elapsedSec, maxPoints)
	out := StreamsOutput{ActivityID: id, Points: len(grid), TimeSec: grid, Series: []StreamSeries{}}
	for j, i := range present {
		c := streamChannels[i]
		out.Series = append(out.Series, StreamSeries{Name: c.storedType, Unit: c.unit, Values: values[j]})
		if c.storedType != "speed" {
			continue
		}
		pace := make([]*float64, len(values[j]))
		for b, v := range values[j] {
			if v != nil && *v >= minPaceSpeed {
				p := round(1000 / *v, 1)
				pace[b] = &p
			}
		}
		out.Series = append(out.Series, StreamSeries{Name: "pace", Unit: "s/km", Values: pace})
	}
	return out
}
