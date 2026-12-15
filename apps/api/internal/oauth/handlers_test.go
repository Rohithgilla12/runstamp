package oauth

import "testing"

func TestRegisterRequestValidate(t *testing.T) {
	ok := []string{"https://claude.ai/cb"}
	cases := []struct {
		name string
		req  registerRequest
		want string
	}{
		{"minimal", registerRequest{RedirectURIs: ok}, ""},
		{"public client with refresh grant listed", registerRequest{RedirectURIs: ok, GrantTypes: []string{"authorization_code", "refresh_token"}, ResponseTypes: []string{"code"}}, ""},
		{"no redirect uris", registerRequest{}, "invalid_redirect_uri"},
		{"six redirect uris", registerRequest{RedirectURIs: []string{"https://a/1", "https://a/2", "https://a/3", "https://a/4", "https://a/5", "https://a/6"}}, "invalid_redirect_uri"},
		{"one bad uri among good", registerRequest{RedirectURIs: []string{"https://a/1", "http://evil.example/cb"}}, "invalid_redirect_uri"},
		{"implicit grant only", registerRequest{RedirectURIs: ok, GrantTypes: []string{"implicit"}}, "invalid_client_metadata"},
		{"token response type", registerRequest{RedirectURIs: ok, ResponseTypes: []string{"token"}}, "invalid_client_metadata"},
	}
	for _, c := range cases {
		if got, _ := c.req.validate(); got != c.want {
			t.Errorf("%s: validate = %q; want %q", c.name, got, c.want)
		}
	}
}
