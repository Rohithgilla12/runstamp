package handlers

import (
	"strings"
	"testing"
)

func TestParseTokenName(t *testing.T) {
	cases := []struct {
		raw   string
		want  string
		valid bool
	}{
		{"  Claude Desktop ", "Claude Desktop", true},
		{"", "", false},
		{"   ", "", false},
		{strings.Repeat("é", 40), strings.Repeat("é", 40), true},
		{strings.Repeat("a", 41), strings.Repeat("a", 41), false},
	}
	for _, c := range cases {
		got, valid := parseTokenName(c.raw)
		if got != c.want || valid != c.valid {
			t.Errorf("parseTokenName(%q) = %q, %v; want %q, %v", c.raw, got, valid, c.want, c.valid)
		}
	}
}
