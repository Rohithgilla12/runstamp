package middleware

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCORSSplitsOpenAndRestrictedPaths(t *testing.T) {
	h := CORS([]string{"https://app.example"}, func(path string) bool { return path == "/oauth/token" })(
		http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusTeapot) }))

	cases := []struct {
		name, method, path, origin, wantOrigin string
	}{
		{"open path, stranger preflight", http.MethodOptions, "/oauth/token", "https://inspector.example", "*"},
		{"open path, stranger request", http.MethodPost, "/oauth/token", "https://inspector.example", "*"},
		{"restricted path, stranger preflight", http.MethodOptions, "/mcp", "https://inspector.example", ""},
		{"restricted path, stranger request", http.MethodPost, "/mcp", "https://inspector.example", ""},
		{"restricted path, allowed origin", http.MethodOptions, "/mcp", "https://app.example", "https://app.example"},
	}
	for _, c := range cases {
		req := httptest.NewRequest(c.method, c.path, nil)
		req.Header.Set("Origin", c.origin)
		if c.method == http.MethodOptions {
			req.Header.Set("Access-Control-Request-Method", http.MethodPost)
			req.Header.Set("Access-Control-Request-Headers", "authorization, mcp-protocol-version")
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if got := rec.Header().Get("Access-Control-Allow-Origin"); got != c.wantOrigin {
			t.Errorf("%s: Access-Control-Allow-Origin = %q; want %q", c.name, got, c.wantOrigin)
		}
		if c.method == http.MethodOptions && c.wantOrigin != "" {
			if got := strings.ToLower(rec.Header().Get("Access-Control-Allow-Headers")); !strings.Contains(got, "mcp-protocol-version") {
				t.Errorf("%s: Access-Control-Allow-Headers = %q; want mcp-protocol-version allowed", c.name, got)
			}
		}
	}

	req := httptest.NewRequest(http.MethodPost, "/mcp", nil)
	req.Header.Set("Origin", "https://app.example")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if got := rec.Header().Get("Access-Control-Expose-Headers"); !strings.Contains(got, "Www-Authenticate") && !strings.Contains(got, "WWW-Authenticate") {
		t.Errorf("Access-Control-Expose-Headers = %q; want WWW-Authenticate exposed", got)
	}
}
