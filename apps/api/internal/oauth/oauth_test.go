package oauth

import (
	"strings"
	"testing"
)

func TestVerifyPKCE(t *testing.T) {
	// RFC 7636 appendix B.
	const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"

	if !verifyPKCE(verifier, challenge) {
		t.Fatal("RFC 7636 example verifier rejected")
	}
	cases := map[string][2]string{
		"wrong verifier":      {strings.Repeat("a", 43), challenge},
		"verifier too short":  {"short", s256("short")},
		"verifier too long":   {strings.Repeat("a", 129), s256(strings.Repeat("a", 129))},
		"plain method":        {challenge, challenge},
		"empty verifier":      {"", challenge},
		"truncated challenge": {verifier, challenge[:42]},
	}
	for name, c := range cases {
		if verifyPKCE(c[0], c[1]) {
			t.Errorf("%s: verifyPKCE accepted", name)
		}
	}
	if !validChallenge(challenge) || validChallenge(challenge[:42]) || validChallenge("not base64url!") {
		t.Error("validChallenge must accept only a 32-byte base64url digest")
	}
}

func TestValidateRedirectURI(t *testing.T) {
	cases := []struct {
		uri string
		ok  bool
	}{
		{"https://claude.ai/api/mcp/auth_callback", true},
		{"https://chatgpt.com/connector_platform_oauth_redirect?x=1", true},
		{"http://localhost:53682/callback", true},
		{"http://localhost/callback", true},
		{"http://127.0.0.1:8976/oauth/callback", true},
		{"http://[::1]:4000/cb", true},
		{"http://example.com/callback", false},
		{"http://localhost.evil.com/callback", false},
		{"http://127.0.0.1.evil.com/callback", false},
		{"http://192.168.1.10/callback", false},
		{"https://example.com/cb#fragment", false},
		{"https://example.com/cb#", false},
		{"https://user:pass@example.com/cb", false},
		{"https:///cb", false},
		{"cursor://anysphere.cursor-mcp/oauth/callback", false},
		{"javascript:alert(1)", false},
		{"/relative/callback", false},
		{"", false},
		{"https://example.com/" + strings.Repeat("a", maxRedirectURILen), false},
	}
	for _, c := range cases {
		if err := validateRedirectURI(c.uri); (err == nil) != c.ok {
			t.Errorf("validateRedirectURI(%q) err = %v; want ok=%v", c.uri, err, c.ok)
		}
	}
}

func TestNormalizeUserCode(t *testing.T) {
	cases := []struct {
		raw, want string
		ok        bool
	}{
		{"ABCD2345", "ABCD2345", true},
		{"abcd-2345", "ABCD2345", true},
		{" abcd 2345 ", "ABCD2345", true},
		{"AB-CD-23-45", "ABCD2345", true},
		{"ABCD234", "", false},
		{"ABCD23456", "", false},
		{"ABCD234O", "", false},
		{"ABCD2341", "", false},
		{"ABCD_345", "", false},
		{"", "", false},
	}
	for _, c := range cases {
		got, ok := NormalizeUserCode(c.raw)
		if got != c.want || ok != c.ok {
			t.Errorf("NormalizeUserCode(%q) = %q, %v; want %q, %v", c.raw, got, ok, c.want, c.ok)
		}
	}
	if got := FormatUserCode("ABCD2345"); got != "ABCD-2345" {
		t.Errorf("FormatUserCode = %q; want ABCD-2345", got)
	}
}

func TestNewUserCodeRoundTrips(t *testing.T) {
	seen := map[string]bool{}
	for range 200 {
		code, err := newUserCode()
		if err != nil {
			t.Fatal(err)
		}
		if got, ok := NormalizeUserCode(FormatUserCode(code)); !ok || got != code {
			t.Fatalf("generated code %q does not survive format and normalise", code)
		}
		seen[code] = true
	}
	if len(seen) != 200 {
		t.Fatalf("200 generated codes held %d distinct values", len(seen))
	}
}

func TestStatusTransitions(t *testing.T) {
	all := []Status{StatusPending, StatusApproved, StatusDenied, StatusExchanged}
	legal := map[[2]Status]bool{
		{StatusPending, StatusApproved}:   true,
		{StatusPending, StatusDenied}:     true,
		{StatusApproved, StatusExchanged}: true,
	}
	for _, from := range all {
		for _, to := range all {
			if got := from.canMoveTo(to); got != legal[[2]Status{from, to}] {
				t.Errorf("%s to %s allowed = %v; want %v", from, to, got, !got)
			}
		}
	}
}

func TestClientName(t *testing.T) {
	if got := clientName("   "); got != defaultClientName {
		t.Errorf("blank name = %q; want %q", got, defaultClientName)
	}
	if got := clientName("  Claude  "); got != "Claude" {
		t.Errorf("clientName = %q; want Claude", got)
	}
	for _, spoof := range []string{"Runstamp", "Runstamp Official", "runSTAMP app"} {
		if got := clientName(spoof); got != defaultClientName {
			t.Errorf("clientName(%q) = %q; want %q", spoof, got, defaultClientName)
		}
	}
	if got := clientName(strings.Repeat("é", 80)); got != strings.Repeat("é", maxClientName) {
		t.Errorf("long name kept %d runes; want %d", len([]rune(got)), maxClientName)
	}
}

func TestRedirectWithKeepsExistingQuery(t *testing.T) {
	got := redirectWith("https://app.example/cb?tenant=7", map[string][]string{"code": {"abc"}, "state": {"x y"}})
	if got != "https://app.example/cb?code=abc&state=x+y&tenant=7" {
		t.Errorf("redirectWith = %q", got)
	}
}
