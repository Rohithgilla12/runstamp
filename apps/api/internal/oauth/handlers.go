package oauth

import (
	_ "embed"
	"encoding/json"
	"errors"
	"html/template"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/modelcontextprotocol/go-sdk/auth"
	"github.com/modelcontextprotocol/go-sdk/oauthex"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/users"
)

//go:embed authorize.html
var pagesHTML string

var pages = template.Must(template.New("pages").Parse(pagesHTML))

const (
	cookiePrefix    = "rs_oauth_"
	maxRegisterBody = 16 << 10
	maxTokenBody    = 16 << 10
)

type Handler struct {
	Store *Store
	Users *users.Repo
	Log   *slog.Logger

	base string
}

func NewHandler(store *Store, usersRepo *users.Repo, publicBaseURL string, log *slog.Logger) *Handler {
	return &Handler{Store: store, Users: usersRepo, Log: log, base: strings.TrimRight(publicBaseURL, "/")}
}

func (h *Handler) resource() string { return h.base + "/mcp" }

// ResourceMetadataURL is what /mcp names in its WWW-Authenticate challenge.
func ResourceMetadataURL(publicBaseURL string) string {
	return strings.TrimRight(publicBaseURL, "/") + "/.well-known/oauth-protected-resource/mcp"
}

// OpenCORS reports the routes browser-based MCP clients call from any origin; none of them reads a cookie.
func OpenCORS(path string) bool {
	return strings.HasPrefix(path, "/.well-known/") || path == "/oauth/register" || path == "/oauth/token"
}

// PublicRoutes mounts discovery and the OAuth endpoints at the router root.
func (h *Handler) PublicRoutes(r chi.Router) {
	prm := auth.ProtectedResourceMetadataHandler(&oauthex.ProtectedResourceMetadata{
		Resource:               h.resource(),
		AuthorizationServers:   []string{h.base},
		ScopesSupported:        []string{Scope},
		BearerMethodsSupported: []string{"header"},
		ResourceName:           "Runstamp",
	})
	r.Method(http.MethodGet, "/.well-known/oauth-protected-resource", prm)
	r.Method(http.MethodGet, "/.well-known/oauth-protected-resource/mcp", prm)
	r.Get("/.well-known/oauth-authorization-server", h.serverMetadata)
	r.Post("/oauth/register", h.register)
	r.Get("/oauth/authorize", h.authorize)
	r.Get("/oauth/authorize/status", h.authorizeStatus)
	r.Post("/oauth/token", h.token)
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

type oauthError struct {
	Error       string `json:"error"`
	Description string `json:"error_description,omitempty"`
}

func writeOAuthError(w http.ResponseWriter, code, description string) {
	writeJSON(w, http.StatusBadRequest, oauthError{Error: code, Description: description})
}

func (h *Handler) serverMetadata(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"issuer":                                         h.base,
		"authorization_endpoint":                         h.base + "/oauth/authorize",
		"token_endpoint":                                 h.base + "/oauth/token",
		"registration_endpoint":                          h.base + "/oauth/register",
		"response_types_supported":                       []string{"code"},
		"grant_types_supported":                          []string{"authorization_code"},
		"code_challenge_methods_supported":               []string{"S256"},
		"token_endpoint_auth_methods_supported":          []string{"none"},
		"scopes_supported":                               []string{Scope},
		"authorization_response_iss_parameter_supported": true,
	})
}

type registerRequest struct {
	ClientName              string   `json:"client_name"`
	RedirectURIs            []string `json:"redirect_uris"`
	TokenEndpointAuthMethod *string  `json:"token_endpoint_auth_method"`
	GrantTypes              []string `json:"grant_types"`
	ResponseTypes           []string `json:"response_types"`
}

type registerResponse struct {
	ClientID                string   `json:"client_id"`
	ClientIDIssuedAt        int64    `json:"client_id_issued_at"`
	ClientName              string   `json:"client_name"`
	RedirectURIs            []string `json:"redirect_uris"`
	TokenEndpointAuthMethod string   `json:"token_endpoint_auth_method"`
	GrantTypes              []string `json:"grant_types"`
	ResponseTypes           []string `json:"response_types"`
}

// validate returns the RFC 7591 error code and description for the first problem found.
func (req *registerRequest) validate() (code, description string) {
	if len(req.RedirectURIs) < 1 || len(req.RedirectURIs) > maxRedirectURIs {
		return "invalid_redirect_uri", "redirect_uris must list 1 to 5 URIs"
	}
	for _, uri := range req.RedirectURIs {
		if err := validateRedirectURI(uri); err != nil {
			return "invalid_redirect_uri", err.Error()
		}
	}
	if req.TokenEndpointAuthMethod != nil && *req.TokenEndpointAuthMethod != "none" {
		return "invalid_client_metadata", `token_endpoint_auth_method must be "none"; this server registers public clients only`
	}
	if req.GrantTypes != nil && !slices.Contains(req.GrantTypes, "authorization_code") {
		return "invalid_client_metadata", "grant_types must include authorization_code"
	}
	if req.ResponseTypes != nil && !slices.Contains(req.ResponseTypes, "code") {
		return "invalid_client_metadata", "response_types must include code"
	}
	return "", ""
}

func (h *Handler) register(w http.ResponseWriter, r *http.Request) {
	var req registerRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxRegisterBody)).Decode(&req); err != nil {
		writeOAuthError(w, "invalid_client_metadata", "body must be a JSON object under 16 KB")
		return
	}
	if code, description := req.validate(); code != "" {
		writeOAuthError(w, code, description)
		return
	}
	client, err := h.Store.RegisterClient(r.Context(), clientName(req.ClientName), req.RedirectURIs)
	if err != nil {
		h.Log.ErrorContext(r.Context(), "oauth: register", "err", err)
		writeJSON(w, http.StatusInternalServerError, oauthError{Error: "server_error"})
		return
	}
	writeJSON(w, http.StatusCreated, registerResponse{
		ClientID:                client.ID,
		ClientIDIssuedAt:        client.CreatedAt.Unix(),
		ClientName:              client.Name,
		RedirectURIs:            client.RedirectURIs,
		TokenEndpointAuthMethod: "none",
		GrantTypes:              []string{"authorization_code"},
		ResponseTypes:           []string{"code"},
	})
}

type authorizePage struct {
	ClientName   string
	Code         string
	DeepLink     template.URL
	RedirectHost string
	RequestID    string
	StatusURL    string
	Nonce        string
	Minutes      int
}

type errorPage struct {
	Title, Detail string
}

func pageHeaders(w http.ResponseWriter, nonce string) {
	script := "'none'"
	if nonce != "" {
		script = "'nonce-" + nonce + "'"
	}
	hd := w.Header()
	hd.Set("Content-Type", "text/html; charset=utf-8")
	hd.Set("Cache-Control", "no-store")
	hd.Set("Referrer-Policy", "no-referrer")
	hd.Set("X-Content-Type-Options", "nosniff")
	hd.Set("Content-Security-Policy",
		"default-src 'none'; style-src 'unsafe-inline'; script-src "+script+
			"; connect-src 'self'; form-action 'none'; frame-ancestors 'none'")
}

func (h *Handler) renderError(w http.ResponseWriter, status int, title, detail string) {
	pageHeaders(w, "")
	w.WriteHeader(status)
	_ = pages.ExecuteTemplate(w, "error", errorPage{Title: title, Detail: detail})
}

// authorizeParams checks everything after the client and redirect URI are trusted; its error goes back on the redirect.
func (h *Handler) authorizeParams(q url.Values) (code, description string) {
	switch {
	case q.Get("response_type") != "code":
		return "unsupported_response_type", "response_type must be code"
	case q.Get("code_challenge") == "":
		return "invalid_request", "code_challenge is required (PKCE)"
	case q.Get("code_challenge_method") != "S256":
		return "invalid_request", "code_challenge_method must be S256"
	case !validChallenge(q.Get("code_challenge")):
		return "invalid_request", "code_challenge must be a base64url SHA-256 digest"
	case len(q.Get("state")) > maxStateLen:
		return "invalid_request", "state is too long"
	case q.Has("resource") && q.Get("resource") != h.resource():
		return "invalid_target", "resource must be " + h.resource()
	}
	return "", ""
}

func (h *Handler) authorize(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	client, err := h.Store.Client(r.Context(), q.Get("client_id"))
	if errors.Is(err, ErrNotFound) {
		h.renderError(w, http.StatusBadRequest, "Unknown client",
			"This agent is not registered with Runstamp. Remove the connection in your agent and add it again.")
		return
	}
	if err != nil {
		h.Log.ErrorContext(r.Context(), "oauth: authorize load client", "err", err)
		h.renderError(w, http.StatusInternalServerError, "Something went wrong", "Try connecting again in a minute.")
		return
	}
	redirectURI := q.Get("redirect_uri")
	// Never redirect to a URI the client did not register: that would make this endpoint an open redirector.
	if !slices.Contains(client.RedirectURIs, redirectURI) {
		h.renderError(w, http.StatusBadRequest, "Redirect not allowed",
			"The address this agent asked to return to is not one it registered.")
		return
	}
	if code, description := h.authorizeParams(q); code != "" {
		params := url.Values{"error": {code}, "error_description": {description}, "iss": {h.base}}
		if q.Has("state") {
			params.Set("state", q.Get("state"))
		}
		http.Redirect(w, r, redirectWith(redirectURI, params), http.StatusFound)
		return
	}

	req, secret, err := h.Store.CreateRequest(r.Context(), client, redirectURI, q.Get("code_challenge"), q.Get("state"), q.Get("scope"))
	if err != nil {
		h.Log.ErrorContext(r.Context(), "oauth: create request", "err", err)
		h.renderError(w, http.StatusInternalServerError, "Something went wrong", "Try connecting again in a minute.")
		return
	}
	nonce, err := randomToken(16)
	if err != nil {
		h.renderError(w, http.StatusInternalServerError, "Something went wrong", "Try connecting again in a minute.")
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     cookiePrefix + req.ID,
		Value:    secret,
		Path:     "/oauth",
		MaxAge:   int((requestTTL + issueGrace).Seconds()),
		HttpOnly: true,
		// Plain-http dev on localhost would drop a Secure cookie.
		Secure:   strings.HasPrefix(h.base, "https://"),
		SameSite: http.SameSiteLaxMode,
	})
	pageHeaders(w, nonce)
	_ = pages.ExecuteTemplate(w, "authorize", authorizePage{
		ClientName:   req.ClientName,
		Code:         FormatUserCode(req.UserCode),
		DeepLink:     template.URL("runstamp://agents/approve?code=" + req.UserCode),
		RedirectHost: redirectHost(req.RedirectURI),
		RequestID:    req.ID,
		StatusURL:    h.base + "/oauth/authorize/status?request=" + req.ID,
		Nonce:        nonce,
		Minutes:      int(requestTTL.Minutes()),
	})
}

type statusResponse struct {
	Status   string `json:"status"`
	Redirect string `json:"redirect,omitempty"`
}

func (h *Handler) authorizeStatus(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("request")
	cookie, err := r.Cookie(cookiePrefix + id)
	if err != nil {
		writeJSON(w, http.StatusNotFound, statusResponse{Status: "expired"})
		return
	}
	req, err := h.Store.RequestForBrowser(r.Context(), id, cookie.Value)
	if errors.Is(err, ErrNotFound) {
		writeJSON(w, http.StatusNotFound, statusResponse{Status: "expired"})
		return
	}
	if err != nil {
		h.Log.ErrorContext(r.Context(), "oauth: status", "err", err)
		writeJSON(w, http.StatusInternalServerError, oauthError{Error: "server_error"})
		return
	}
	out, err := h.browserStatus(r, req)
	if err != nil {
		h.Log.ErrorContext(r.Context(), "oauth: issue code", "err", err)
		writeJSON(w, http.StatusInternalServerError, oauthError{Error: "server_error"})
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) browserStatus(r *http.Request, req *Request) (statusResponse, error) {
	params := url.Values{"iss": {h.base}}
	if req.State != "" {
		params.Set("state", req.State)
	}
	switch req.Status {
	case StatusDenied:
		params.Set("error", "access_denied")
		return statusResponse{Status: "denied", Redirect: redirectWith(req.RedirectURI, params)}, nil
	case StatusApproved:
		if req.CodeIssued {
			return statusResponse{Status: "complete"}, nil
		}
		code, ok, err := h.Store.IssueCode(r.Context(), req.ID)
		if err != nil {
			return statusResponse{}, err
		}
		if !ok && req.Expired {
			return statusResponse{Status: "expired"}, nil
		}
		if !ok {
			// Another poll won the race for the single code.
			return statusResponse{Status: "complete"}, nil
		}
		params.Set("code", code)
		return statusResponse{Status: "approved", Redirect: redirectWith(req.RedirectURI, params)}, nil
	case StatusExchanged:
		return statusResponse{Status: "complete"}, nil
	}
	if req.Expired {
		return statusResponse{Status: "expired"}, nil
	}
	return statusResponse{Status: "pending"}, nil
}

type tokenResponse struct {
	AccessToken string `json:"access_token"`
	TokenType   string `json:"token_type"`
	Scope       string `json:"scope"`
}

func (h *Handler) token(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxTokenBody)
	if err := r.ParseForm(); err != nil {
		writeOAuthError(w, "invalid_request", "body must be application/x-www-form-urlencoded")
		return
	}
	form := r.PostForm
	if form.Get("grant_type") != "authorization_code" {
		writeOAuthError(w, "unsupported_grant_type", "grant_type must be authorization_code")
		return
	}
	for _, field := range []string{"code", "redirect_uri", "client_id", "code_verifier"} {
		if form.Get(field) == "" {
			writeOAuthError(w, "invalid_request", field+" is required")
			return
		}
	}
	if form.Has("resource") && form.Get("resource") != h.resource() {
		writeOAuthError(w, "invalid_target", "resource must be "+h.resource())
		return
	}
	secret, err := h.Store.Exchange(r.Context(), form.Get("code"), form.Get("client_id"), form.Get("redirect_uri"), form.Get("code_verifier"))
	switch {
	case errors.Is(err, ErrTokenLimit):
		writeOAuthError(w, "invalid_grant", "This runner already has the maximum number of agent connections. Revoke one in Runstamp under Profile, AI agents, then connect again.")
	case errors.Is(err, ErrCodeReplayed):
		writeOAuthError(w, "invalid_grant", "authorization code was already used; the token issued from it has been revoked")
	case errors.Is(err, ErrInvalidGrant):
		writeOAuthError(w, "invalid_grant", "authorization code is invalid or expired, or the client, redirect_uri, or code_verifier does not match")
	case err != nil:
		h.Log.ErrorContext(r.Context(), "oauth: token", "err", err)
		writeJSON(w, http.StatusInternalServerError, oauthError{Error: "server_error"})
	default:
		writeJSON(w, http.StatusOK, tokenResponse{AccessToken: secret, TokenType: "Bearer", Scope: Scope})
	}
}
