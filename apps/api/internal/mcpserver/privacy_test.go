package mcpserver

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"unicode"
)

var locationWords = map[string]bool{
	"lat": true, "lng": true, "lon": true, "latitude": true, "longitude": true, "latlng": true,
	"polyline": true, "coordinates": true, "coords": true, "route": true, "gps": true, "geometry": true, "map": true,
}

func jsonWords(name string) []string {
	var words []string
	var cur strings.Builder
	for _, r := range name {
		if unicode.IsUpper(r) || r == '_' {
			if cur.Len() > 0 {
				words = append(words, cur.String())
				cur.Reset()
			}
		}
		if r != '_' {
			cur.WriteRune(unicode.ToLower(r))
		}
	}
	if cur.Len() > 0 {
		words = append(words, cur.String())
	}
	return words
}

// walkFields reports every JSON field name reachable from t.
func walkFields(t reflect.Type, seen map[reflect.Type]bool, visit func(path, name string)) {
	for t.Kind() == reflect.Pointer || t.Kind() == reflect.Slice || t.Kind() == reflect.Map {
		if t.Kind() == reflect.Map {
			visit(t.String(), "map")
		}
		t = t.Elem()
	}
	if t.Kind() != reflect.Struct || seen[t] {
		return
	}
	seen[t] = true
	for i := range t.NumField() {
		f := t.Field(i)
		name, _, _ := strings.Cut(f.Tag.Get("json"), ",")
		if !f.Anonymous {
			if name == "" {
				name = f.Name
			}
			visit(t.Name()+"."+f.Name, name)
		}
		walkFields(f.Type, seen, visit)
	}
}

func TestOutputTypesCarryNoLocationFields(t *testing.T) {
	outputs := []any{
		ProfileOutput{}, ListActivitiesOutput{}, ActivityDetail{}, StreamsOutput{},
		TrainingSummaryOutput{}, PersonalRecordsOutput{}, StampsOutput{}, PlacesOutput{},
	}
	seen := map[reflect.Type]bool{}
	for _, o := range outputs {
		walkFields(reflect.TypeOf(o), seen, func(path, name string) {
			for _, w := range jsonWords(name) {
				if locationWords[w] {
					t.Errorf("%s (json %q) looks like location data; MCP outputs must not carry coordinates or routes", path, name)
				}
			}
		})
	}
}

func TestStreamAllowlistExcludesLatlng(t *testing.T) {
	for _, typ := range streamTypes() {
		if typ == "latlng" {
			t.Fatal("latlng is in the MCP stream allowlist")
		}
	}
}

// assertNoCoordinates fails if a seeded coordinate or a location key appears in tool output.
func assertNoCoordinates(t *testing.T, label string, out any) {
	t.Helper()
	body, err := json.Marshal(out)
	if err != nil {
		t.Fatal(err)
	}
	s := string(body)
	for _, needle := range []string{"17.385", "78.486", "17.39", "78.49", "latlng", "start_latlng", "polyline", "summary_polyline"} {
		if strings.Contains(s, needle) {
			t.Errorf("%s output contains %q:\n%s", label, needle, s)
		}
	}
}
