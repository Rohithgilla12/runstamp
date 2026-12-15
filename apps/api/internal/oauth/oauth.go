// Package oauth is the authorization server for /mcp: public clients, PKCE, approval on the runner's phone.
package oauth

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	Scope = "read"

	requestTTL = 10 * time.Minute
	codeTTL    = 60 * time.Second
	// An approval in the last seconds of the window still reaches the polling browser.
	issueGrace = time.Minute
	purgeAfter = 24 * time.Hour

	clientIDPrefix    = "rsc_"
	defaultClientName = "MCP client"
	maxClientName     = 60
	maxRedirectURIs   = 5
	maxRedirectURILen = 2000
	maxStateLen       = 2000
	maxScopeLen       = 200

	// No 0/O or 1/I, so a code read off one screen and typed on another can't be misread.
	userCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	userCodeLen      = 8
)

var (
	ErrNotFound       = errors.New("oauth: not found")
	ErrInvalidGrant   = errors.New("oauth: invalid grant")
	ErrCodeReplayed   = errors.New("oauth: authorization code replayed")
	ErrTokenLimit     = errors.New("oauth: token limit reached")
	errIllegalAdvance = errors.New("oauth: illegal status transition")
)

type Status string

const (
	StatusPending   Status = "pending"
	StatusApproved  Status = "approved"
	StatusDenied    Status = "denied"
	StatusExchanged Status = "exchanged"
)

// transitions is the whole request lifecycle; a status with no entry is terminal.
var transitions = map[Status][]Status{
	StatusPending:  {StatusApproved, StatusDenied},
	StatusApproved: {StatusExchanged},
}

func (s Status) canMoveTo(to Status) bool {
	for _, next := range transitions[s] {
		if next == to {
			return true
		}
	}
	return false
}

type Client struct {
	ID           string
	Name         string
	RedirectURIs []string
	CreatedAt    time.Time
}

type Request struct {
	ID            string
	UserCode      string
	ClientID      string
	ClientName    string
	RedirectURI   string
	CodeChallenge string
	State         string
	Status        Status
	CodeIssued    bool
	CreatedAt     time.Time
	ExpiresAt     time.Time
	Expired       bool

	browserSecretHash []byte
}

func randomToken(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("oauth: random: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

func hashSecret(secret string) []byte {
	sum := sha256.Sum256([]byte(secret))
	return sum[:]
}

func secretMatches(secret string, hash []byte) bool {
	return subtle.ConstantTimeCompare(hashSecret(secret), hash) == 1
}

func newUserCode() (string, error) {
	buf := make([]byte, userCodeLen)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("oauth: random: %w", err)
	}
	// 256 is a multiple of the 32-letter alphabet, so the modulo carries no bias.
	for i, b := range buf {
		buf[i] = userCodeAlphabet[int(b)%len(userCodeAlphabet)]
	}
	return string(buf), nil
}

// NormalizeUserCode accepts what a runner types: any case, with or without the dash or spaces.
func NormalizeUserCode(raw string) (string, bool) {
	code := strings.ToUpper(strings.NewReplacer("-", "", " ", "").Replace(raw))
	if len(code) != userCodeLen {
		return "", false
	}
	for _, r := range code {
		if !strings.ContainsRune(userCodeAlphabet, r) {
			return "", false
		}
	}
	return code, true
}

func FormatUserCode(code string) string {
	if len(code) != userCodeLen {
		return code
	}
	return code[:4] + "-" + code[4:]
}

func s256(verifier string) string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

// validChallenge reports whether s is shaped like a base64url SHA-256 digest.
func validChallenge(s string) bool {
	raw, err := base64.RawURLEncoding.DecodeString(s)
	return err == nil && len(raw) == sha256.Size
}

func verifyPKCE(verifier, challenge string) bool {
	// RFC 7636 §4.1 bounds the verifier at 43 to 128 characters.
	if len(verifier) < 43 || len(verifier) > 128 {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(s256(verifier)), []byte(challenge)) == 1
}

// validateRedirectURI allows https anywhere and plain http only on loopback, where native clients listen.
func validateRedirectURI(raw string) error {
	if len(raw) > maxRedirectURILen {
		return errors.New("redirect_uri is too long")
	}
	u, err := url.Parse(raw)
	if err != nil {
		return errors.New("redirect_uri is not a valid URL")
	}
	if u.Fragment != "" || u.RawFragment != "" || strings.Contains(raw, "#") {
		return errors.New("redirect_uri must not contain a fragment")
	}
	if u.User != nil || u.Hostname() == "" {
		return errors.New("redirect_uri must be an absolute URL without credentials")
	}
	switch u.Scheme {
	case "https":
		return nil
	case "http":
		switch u.Hostname() {
		case "localhost", "127.0.0.1", "::1":
			return nil
		}
		return errors.New("http redirect_uri is only allowed on localhost, 127.0.0.1, or [::1]")
	}
	return errors.New("redirect_uri must use https, or http on loopback")
}

func clientName(raw string) string {
	name := strings.TrimSpace(raw)
	// Names are self-chosen by unauthenticated registrants; never let one pose as Runstamp itself.
	if name == "" || strings.Contains(strings.ToLower(name), "runstamp") {
		return defaultClientName
	}
	return truncateRunes(name, maxClientName)
}

func truncateRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return strings.TrimSpace(string([]rune(s)[:n]))
}

// redirectWith appends params to a registered redirect URI, keeping any query it already has.
func redirectWith(redirectURI string, params url.Values) string {
	u, err := url.Parse(redirectURI)
	if err != nil {
		return redirectURI
	}
	q := u.Query()
	for k, v := range params {
		q[k] = v
	}
	u.RawQuery = q.Encode()
	return u.String()
}

func redirectHost(redirectURI string) string {
	u, err := url.Parse(redirectURI)
	if err != nil {
		return ""
	}
	return u.Host
}
