package oauth_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	sdkauth "github.com/modelcontextprotocol/go-sdk/auth"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/modelcontextprotocol/go-sdk/oauthex"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/auth"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/mcpserver"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/mcptokens"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/middleware"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/oauth"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/users"
)

const (
	runnerUID   = "oauth-e2e-runner"
	callbackURL = "http://127.0.0.1:53682/callback"
	// RFC 7636 appendix B.
	verifier  = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
)

var (
	statusURLPattern = regexp.MustCompile(`"(http://[^"]+/oauth/authorize/status\?request=[0-9a-f-]{36})"`)
	userCodePattern  = regexp.MustCompile(`aria-label="Code ([A-Z2-9]{4}-[A-Z2-9]{4})"`)
)

type server struct {
	base   string
	pool   *pgxpool.Pool
	tokens *mcptokens.Repo
	userID string
}

// newServer mounts the routes the way cmd/server does, with a stand-in for Firebase on the app routes.
func newServer(t *testing.T) server {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL_TEST")
	if dsn == "" {
		t.Skip("set DATABASE_URL_TEST to run integration tests")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(pool.Close)

	_, _ = pool.Exec(ctx, `DELETE FROM users WHERE firebase_uid = $1`, runnerUID)
	var userID string
	if err := pool.QueryRow(ctx, `INSERT INTO users (firebase_uid) VALUES ($1) RETURNING id`, runnerUID).Scan(&userID); err != nil {
		t.Fatalf("seed user: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, userID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM oauth_clients WHERE client_name LIKE 'Agent e2e%'`)
	})

	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	tokens := mcptokens.NewRepo(pool)
	srv := httptest.NewUnstartedServer(nil)
	base := "http://" + srv.Listener.Addr().String()
	h := oauth.NewHandler(oauth.NewStore(pool, tokens), users.NewRepo(pool), base, log)

	r := chi.NewRouter()
	r.Use(middleware.CORS([]string{"https://app.example"}, oauth.OpenCORS))
	r.Handle("/mcp", mcpserver.Handler(pool, tokens, oauth.ResourceMetadataURL(base), log))
	h.PublicRoutes(r)
	r.Route("/v1", func(r chi.Router) {
		r.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
				next.ServeHTTP(w, req.WithContext(auth.NewContext(req.Context(), &auth.VerifiedToken{UID: runnerUID})))
			})
		})
		h.AppRoutes(r)
	})
	srv.Config.Handler = r
	srv.Start()
	t.Cleanup(srv.Close)
	return server{base: base, pool: pool, tokens: tokens, userID: userID}
}

func noRedirects(jar http.CookieJar) *http.Client {
	return &http.Client{Jar: jar, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

func decode[T any](t *testing.T, res *http.Response, wantStatus int) T {
	t.Helper()
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	if res.StatusCode != wantStatus {
		t.Fatalf("%s %s = %d %s; want %d", res.Request.Method, res.Request.URL.Path, res.StatusCode, body, wantStatus)
	}
	var out T
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("decode %s: %v", body, err)
	}
	return out
}

func get(t *testing.T, c *http.Client, rawURL string) *http.Response {
	t.Helper()
	res, err := c.Get(rawURL)
	if err != nil {
		t.Fatalf("GET %s: %v", rawURL, err)
	}
	return res
}

func post(t *testing.T, c *http.Client, rawURL, contentType, body string) *http.Response {
	t.Helper()
	res, err := c.Post(rawURL, contentType, strings.NewReader(body))
	if err != nil {
		t.Fatalf("POST %s: %v", rawURL, err)
	}
	return res
}

type status struct {
	Status   string `json:"status"`
	Redirect string `json:"redirect"`
}

type oauthErr struct {
	Error       string `json:"error"`
	Description string `json:"error_description"`
}

// browser is one tab on the authorize page: its cookie jar, the code it shows, and its status URL.
type browser struct {
	client    *http.Client
	statusURL string
	userCode  string
	page      string
	header    http.Header
}

func openAuthorizePage(t *testing.T, authorizeURL string) browser {
	t.Helper()
	jar, _ := cookiejar.New(nil)
	b := browser{client: noRedirects(jar)}
	res := get(t, b.client, authorizeURL)
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("authorize = %d %s; want the approval page", res.StatusCode, body)
	}
	b.page, b.header = string(body), res.Header
	// html/template escapes the URL inside the script; undo that before matching.
	unescaped := strings.NewReplacer(`\/`, `/`, `&`, `&`, `=`, `=`).Replace(b.page)
	m := statusURLPattern.FindStringSubmatch(unescaped)
	c := userCodePattern.FindStringSubmatch(b.page)
	if m == nil || c == nil {
		t.Fatalf("page lacks a status URL or a user code:\n%s", b.page)
	}
	b.statusURL, b.userCode = m[1], c[1]
	return b
}

func (b browser) poll(t *testing.T) status {
	t.Helper()
	return decode[status](t, get(t, b.client, b.statusURL), http.StatusOK)
}

func register(t *testing.T, base, name string) string {
	t.Helper()
	body := fmt.Sprintf(`{"client_name":%q,"redirect_uris":[%q],"token_endpoint_auth_method":"client_secret_post","grant_types":["authorization_code"],"response_types":["code"]}`, name, callbackURL)
	out := decode[map[string]any](t, post(t, http.DefaultClient, base+"/oauth/register", "application/json", body), http.StatusCreated)
	id, _ := out["client_id"].(string)
	if !strings.HasPrefix(id, "rsc_") || out["client_name"] != name || out["token_endpoint_auth_method"] != "none" {
		t.Fatalf("registration response = %v", out)
	}
	if issued, _ := out["client_id_issued_at"].(float64); issued <= 0 {
		t.Fatalf("client_id_issued_at = %v; want a unix time", out["client_id_issued_at"])
	}
	return id
}

func authorizeURL(base, clientID string, override url.Values) string {
	q := url.Values{
		"response_type":         {"code"},
		"client_id":             {clientID},
		"redirect_uri":          {callbackURL},
		"code_challenge":        {challenge},
		"code_challenge_method": {"S256"},
		"state":                 {"st-123"},
		"scope":                 {"read"},
		"resource":              {base + "/mcp"},
	}
	for k, v := range override {
		if v == nil {
			q.Del(k)
		} else {
			q[k] = v
		}
	}
	return base + "/oauth/authorize?" + q.Encode()
}

func exchange(t *testing.T, base string, form url.Values) *http.Response {
	t.Helper()
	return post(t, http.DefaultClient, base+"/oauth/token", "application/x-www-form-urlencoded", form.Encode())
}

func TestDiscovery(t *testing.T) {
	s := newServer(t)

	res := post(t, http.DefaultClient, s.base+"/mcp", "application/json", `{}`)
	res.Body.Close()
	wantChallenge := `resource_metadata="` + s.base + `/.well-known/oauth-protected-resource/mcp"`
	if got := res.Header.Get("WWW-Authenticate"); res.StatusCode != http.StatusUnauthorized || !strings.Contains(got, wantChallenge) {
		t.Fatalf("unauthenticated /mcp = %d, WWW-Authenticate %q; want 401 carrying %s", res.StatusCode, got, wantChallenge)
	}

	for _, path := range []string{"/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"} {
		res := get(t, http.DefaultClient, s.base+path)
		if got := res.Header.Get("Access-Control-Allow-Origin"); got != "*" {
			t.Errorf("%s Access-Control-Allow-Origin = %q; want *", path, got)
		}
		prm := decode[oauthex.ProtectedResourceMetadata](t, res, http.StatusOK)
		if prm.Resource != s.base+"/mcp" || len(prm.AuthorizationServers) != 1 || prm.AuthorizationServers[0] != s.base ||
			strings.Join(prm.ScopesSupported, ",") != "read" || strings.Join(prm.BearerMethodsSupported, ",") != "header" || prm.ResourceName != "Runstamp" {
			t.Errorf("%s = %+v", path, prm)
		}
	}

	asm := decode[oauthex.AuthServerMeta](t, get(t, http.DefaultClient, s.base+"/.well-known/oauth-authorization-server"), http.StatusOK)
	one := func(v []string) string { return strings.Join(v, ",") }
	if asm.Issuer != s.base || asm.AuthorizationEndpoint != s.base+"/oauth/authorize" || asm.TokenEndpoint != s.base+"/oauth/token" ||
		asm.RegistrationEndpoint != s.base+"/oauth/register" || one(asm.ResponseTypesSupported) != "code" ||
		one(asm.GrantTypesSupported) != "authorization_code" || one(asm.CodeChallengeMethodsSupported) != "S256" ||
		one(asm.TokenEndpointAuthMethodsSupported) != "none" || one(asm.ScopesSupported) != "read" {
		t.Errorf("authorization server metadata = %+v", asm)
	}
}

func TestCORS(t *testing.T) {
	s := newServer(t)
	preflight := func(path string) string {
		req, _ := http.NewRequest(http.MethodOptions, s.base+path, nil)
		req.Header.Set("Origin", "https://inspector.example")
		req.Header.Set("Access-Control-Request-Method", http.MethodPost)
		req.Header.Set("Access-Control-Request-Headers", "content-type")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.Header.Get("Access-Control-Allow-Origin")
	}
	for _, path := range []string{"/oauth/register", "/oauth/token", "/.well-known/oauth-authorization-server"} {
		if got := preflight(path); got != "*" {
			t.Errorf("preflight %s Access-Control-Allow-Origin = %q; want *", path, got)
		}
	}
	// These read the browser cookie or a Firebase session, so a foreign origin gets nothing.
	for _, path := range []string{"/oauth/authorize/status", "/v1/oauth/requests/ABCD2345/approve", "/mcp"} {
		if got := preflight(path); got != "" {
			t.Errorf("preflight %s Access-Control-Allow-Origin = %q; want none", path, got)
		}
	}
}

func TestRegisterRejectsBadMetadata(t *testing.T) {
	s := newServer(t)
	cases := map[string][2]string{
		"invalid_redirect_uri":    {`{"client_name":"Agent e2e","redirect_uris":["http://evil.example/cb"]}`, "application/json"},
		"invalid_client_metadata": {`{"client_name":"Agent e2e","redirect_uris":["https://ok.example/cb"],"grant_types":["implicit"]}`, "application/json"},
	}
	for want, c := range cases {
		out := decode[oauthErr](t, post(t, http.DefaultClient, s.base+"/oauth/register", c[1], c[0]), http.StatusBadRequest)
		if out.Error != want || out.Description == "" {
			t.Errorf("register error = %+v; want %s with a description", out, want)
		}
	}
	big := `{"client_name":"` + strings.Repeat("a", 20<<10) + `","redirect_uris":["https://ok.example/cb"]}`
	if out := decode[oauthErr](t, post(t, http.DefaultClient, s.base+"/oauth/register", "application/json", big), http.StatusBadRequest); out.Error != "invalid_client_metadata" {
		t.Errorf("oversized body error = %+v; want invalid_client_metadata", out)
	}
}

func TestAuthorizeRejections(t *testing.T) {
	s := newServer(t)
	clientID := register(t, s.base, "Agent e2e rejections")
	client := noRedirects(nil)

	// With an untrusted client or redirect URI the browser must stay on our page.
	pages := map[string]url.Values{
		"unknown client":        {"client_id": {"rsc_nobody"}},
		"unregistered redirect": {"redirect_uri": {"http://127.0.0.1:53682/other"}},
		"redirect off loopback": {"redirect_uri": {"https://evil.example/callback"}},
	}
	for name, override := range pages {
		res := get(t, client, authorizeURL(s.base, clientID, override))
		res.Body.Close()
		if res.StatusCode != http.StatusBadRequest || res.Header.Get("Location") != "" || len(res.Cookies()) != 0 {
			t.Errorf("%s: status %d, Location %q, %d cookies; want a 400 page and nothing else", name, res.StatusCode, res.Header.Get("Location"), len(res.Cookies()))
		}
	}

	// Bad parameters from a trusted client also stay on our page: any registrant's redirect must not become an open redirector.
	badParams := map[string]struct {
		override url.Values
		want     string
	}{
		"implicit flow":      {url.Values{"response_type": {"token"}}, "unsupported_response_type"},
		"no pkce":            {url.Values{"code_challenge": nil}, "invalid_request"},
		"plain pkce":         {url.Values{"code_challenge_method": {"plain"}}, "invalid_request"},
		"malformed pkce":     {url.Values{"code_challenge": {"tooshort"}}, "invalid_request"},
		"someone else's api": {url.Values{"resource": {"https://other.example/mcp"}}, "invalid_target"},
		"oversized scope":    {url.Values{"scope": {strings.Repeat("read ", 100)}}, "invalid_scope"},
	}
	for name, c := range badParams {
		res := get(t, client, authorizeURL(s.base, clientID, c.override))
		body, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if res.StatusCode != http.StatusBadRequest || res.Header.Get("Location") != "" || len(res.Cookies()) != 0 || !strings.Contains(string(body), c.want) {
			t.Errorf("%s: status %d, Location %q, %d cookies; want a 400 page naming %s", name, res.StatusCode, res.Header.Get("Location"), len(res.Cookies()), c.want)
		}
	}
}

func TestAuthorizePageAndDenial(t *testing.T) {
	s := newServer(t)
	clientID := register(t, s.base, "Agent e2e <b>denied</b>")
	b := openAuthorizePage(t, authorizeURL(s.base, clientID, nil))

	csp := b.header.Get("Content-Security-Policy")
	for _, want := range []string{"default-src 'none'", "script-src 'nonce-", "connect-src 'self'", "form-action 'none'", "frame-ancestors 'none'"} {
		if !strings.Contains(csp, want) {
			t.Errorf("CSP %q lacks %q", csp, want)
		}
	}
	raw := strings.ReplaceAll(b.userCode, "-", "")
	for _, want := range []string{"Approve a connection", `href="runstamp://agents/approve?code=` + raw + `"`, "127.0.0.1:53682", "expires in 10 minutes", "&lt;b&gt;denied&lt;/b&gt;"} {
		if !strings.Contains(b.page, want) {
			t.Errorf("page lacks %q", want)
		}
	}
	if strings.Contains(b.page, "<b>denied</b>") {
		t.Error("client name reached the page unescaped")
	}
	u, _ := url.Parse(s.base + "/oauth/authorize")
	cookies := b.client.Jar.Cookies(u)
	if len(cookies) != 1 {
		t.Fatalf("jar holds %d cookies for /oauth; want the browser secret", len(cookies))
	}
	root, _ := url.Parse(s.base + "/")
	if len(b.client.Jar.Cookies(root)) != 0 {
		t.Error("browser secret cookie is sent outside /oauth")
	}

	if got := b.poll(t); got.Status != "pending" || got.Redirect != "" {
		t.Fatalf("first poll = %+v; want pending", got)
	}
	stranger := get(t, noRedirects(nil), b.statusURL)
	stranger.Body.Close()
	if stranger.StatusCode != http.StatusNotFound {
		t.Fatalf("poll without the cookie = %d; want 404", stranger.StatusCode)
	}

	decode[map[string]string](t, post(t, http.DefaultClient, s.base+"/v1/oauth/requests/"+b.userCode+"/deny", "application/json", ""), http.StatusOK)
	got := b.poll(t)
	loc, _ := url.Parse(got.Redirect)
	if got.Status != "denied" || !strings.HasPrefix(got.Redirect, callbackURL+"?") || loc.Query().Get("error") != "access_denied" ||
		loc.Query().Get("state") != "st-123" || loc.Query().Get("code") != "" {
		t.Fatalf("poll after deny = %+v; want a redirect with error=access_denied and the state", got)
	}
	res := post(t, http.DefaultClient, s.base+"/v1/oauth/requests/"+b.userCode+"/approve", "application/json", "")
	res.Body.Close()
	if res.StatusCode != http.StatusNotFound {
		t.Fatalf("approve after deny = %d; want 404", res.StatusCode)
	}
}

// TestConnectWithSDKClient is the whole flow a real MCP client runs, from the 401 to tools/list.
func TestConnectWithSDKClient(t *testing.T) {
	s := newServer(t)
	ctx := context.Background()
	const name = "Agent e2e agent"
	var usedCode string

	approveOnPhone := func(_ context.Context, args *sdkauth.AuthorizationArgs) (*sdkauth.AuthorizationResult, error) {
		b := openAuthorizePage(t, args.URL)
		if got := b.poll(t); got.Status != "pending" {
			t.Fatalf("poll before approval = %+v; want pending", got)
		}

		typed := strings.ToLower(b.userCode)
		pending := decode[map[string]string](t, get(t, http.DefaultClient, s.base+"/v1/oauth/requests/"+typed), http.StatusOK)
		if pending["clientName"] != name || pending["redirectHost"] != "127.0.0.1:53682" || pending["status"] != "pending" ||
			pending["createdAt"] == "" || pending["expiresAt"] == "" {
			t.Fatalf("lookup = %v", pending)
		}
		decode[map[string]string](t, post(t, http.DefaultClient, s.base+"/v1/oauth/requests/"+typed+"/approve", "application/json", ""), http.StatusOK)
		again := post(t, http.DefaultClient, s.base+"/v1/oauth/requests/"+typed+"/approve", "application/json", "")
		again.Body.Close()
		if again.StatusCode != http.StatusNotFound {
			t.Fatalf("second approve = %d; want 404", again.StatusCode)
		}

		approved := b.poll(t)
		loc, err := url.Parse(approved.Redirect)
		if err != nil || approved.Status != "approved" || !strings.HasPrefix(approved.Redirect, callbackURL+"?") || loc.Query().Get("code") == "" {
			t.Fatalf("poll after approval = %+v; want a redirect carrying a code", approved)
		}
		if got := b.poll(t); got.Status != "complete" || got.Redirect != "" {
			t.Fatalf("poll after the code was handed out = %+v; want complete with no second code", got)
		}
		usedCode = loc.Query().Get("code")
		return &sdkauth.AuthorizationResult{Code: usedCode, State: loc.Query().Get("state"), Iss: loc.Query().Get("iss")}, nil
	}

	handler, err := sdkauth.NewAuthorizationCodeHandler(&sdkauth.AuthorizationCodeHandlerConfig{
		DynamicClientRegistrationConfig: &sdkauth.DynamicClientRegistrationConfig{
			Metadata: &oauthex.ClientRegistrationMetadata{
				ClientName:              name,
				RedirectURIs:            []string{callbackURL},
				TokenEndpointAuthMethod: "none",
			},
		},
		RedirectURL:              callbackURL,
		AuthorizationCodeFetcher: approveOnPhone,
	})
	if err != nil {
		t.Fatal(err)
	}
	client := mcp.NewClient(&mcp.Implementation{Name: "runstamp-oauth-e2e", Version: "0"}, nil)
	session, err := client.Connect(ctx, &mcp.StreamableClientTransport{
		Endpoint:             s.base + "/mcp",
		OAuthHandler:         handler,
		DisableStandaloneSSE: true,
		MaxRetries:           -1,
	}, nil)
	if err != nil {
		t.Fatalf("connect through OAuth: %v", err)
	}
	t.Cleanup(func() { _ = session.Close() })

	tools, err := session.ListTools(ctx, nil)
	if err != nil {
		t.Fatalf("tools/list with the OAuth access token: %v", err)
	}
	names := map[string]bool{}
	for _, tool := range tools.Tools {
		names[tool.Name] = true
	}
	if !names["get_profile"] || !names["list_activities"] {
		t.Fatalf("tools/list = %v; want the Runstamp tools", names)
	}

	list, err := s.tokens.List(ctx, s.userID)
	if err != nil || len(list) != 1 || list[0].Kind != mcptokens.KindOAuth || list[0].Name != name {
		t.Fatalf("runner's tokens = %+v, %v; want one oauth token named %q", list, err, name)
	}

	source, err := handler.TokenSource(ctx)
	if err != nil {
		t.Fatal(err)
	}
	access, err := source.Token()
	if err != nil {
		t.Fatal(err)
	}
	callMCP := func() int {
		req, _ := http.NewRequest(http.MethodPost, s.base+"/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
		req.Header.Set("Authorization", "Bearer "+access.AccessToken)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	if got := callMCP(); got != http.StatusOK {
		t.Fatalf("raw tools/list with the access token = %d; want 200", got)
	}

	replay := exchange(t, s.base, url.Values{
		"grant_type": {"authorization_code"}, "code": {usedCode}, "redirect_uri": {callbackURL},
		"client_id": {"rsc_whoever"}, "code_verifier": {verifier},
	})
	if out := decode[oauthErr](t, replay, http.StatusBadRequest); out.Error != "invalid_grant" {
		t.Fatalf("replayed code error = %+v; want invalid_grant", out)
	}
	if list, _ := s.tokens.List(ctx, s.userID); len(list) != 0 {
		t.Fatalf("replay left %d tokens; want the minted token revoked", len(list))
	}
	if got := callMCP(); got != http.StatusUnauthorized {
		t.Fatalf("tools/list with the revoked token = %d; want 401", got)
	}
}

func TestTokenEndpoint(t *testing.T) {
	s := newServer(t)
	clientID := register(t, s.base, "Agent e2e token")
	b := openAuthorizePage(t, authorizeURL(s.base, clientID, nil))
	decode[map[string]string](t, post(t, http.DefaultClient, s.base+"/v1/oauth/requests/"+b.userCode+"/approve", "application/json", ""), http.StatusOK)
	loc, _ := url.Parse(b.poll(t).Redirect)
	if loc.Query().Get("iss") != s.base {
		t.Fatalf("redirect iss = %q; want %q", loc.Query().Get("iss"), s.base)
	}
	form := func(override url.Values) url.Values {
		f := url.Values{
			"grant_type": {"authorization_code"}, "code": {loc.Query().Get("code")}, "redirect_uri": {callbackURL},
			"client_id": {clientID}, "code_verifier": {verifier}, "resource": {s.base + "/mcp"},
		}
		for k, v := range override {
			if v == nil {
				f.Del(k)
			} else {
				f[k] = v
			}
		}
		return f
	}

	rejections := map[string]struct {
		override url.Values
		want     string
	}{
		"refresh grant":  {url.Values{"grant_type": {"refresh_token"}}, "unsupported_grant_type"},
		"no verifier":    {url.Values{"code_verifier": nil}, "invalid_request"},
		"wrong verifier": {url.Values{"code_verifier": {strings.Repeat("x", 43)}}, "invalid_grant"},
		"wrong resource": {url.Values{"resource": {"https://other.example/mcp"}}, "invalid_target"},
	}
	for name, c := range rejections {
		if out := decode[oauthErr](t, exchange(t, s.base, form(c.override)), http.StatusBadRequest); out.Error != c.want {
			t.Errorf("%s: error = %+v; want %s", name, out, c.want)
		}
	}

	res := exchange(t, s.base, form(nil))
	if got := res.Header.Get("Cache-Control"); got != "no-store" {
		t.Errorf("token response Cache-Control = %q; want no-store", got)
	}
	tok := decode[map[string]string](t, res, http.StatusOK)
	if !strings.HasPrefix(tok["access_token"], "rsk_") || tok["token_type"] != "Bearer" || tok["scope"] != "read" {
		t.Fatalf("token response = %v", tok)
	}
	if got, err := s.tokens.Resolve(context.Background(), tok["access_token"]); err != nil || got != s.userID {
		t.Fatalf("access token resolves to %q, %v; want the approving runner", got, err)
	}
}
