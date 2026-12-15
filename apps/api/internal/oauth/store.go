package oauth

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgerrcode"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/mcptokens"
)

type Store struct {
	pool   *pgxpool.Pool
	tokens *mcptokens.Repo
}

func NewStore(pool *pgxpool.Pool, tokens *mcptokens.Repo) *Store {
	return &Store{pool: pool, tokens: tokens}
}

type execer interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// advance is the only writer of oauth_requests.status; its WHERE guard lets each transition happen at most once.
func advance(ctx context.Context, q execer, from, to Status, set, where string, args ...any) (bool, error) {
	if !from.canMoveTo(to) {
		return false, fmt.Errorf("%w: %s to %s", errIllegalAdvance, from, to)
	}
	tag, err := q.Exec(ctx, fmt.Sprintf(
		`UPDATE oauth_requests SET status = '%s'%s WHERE status = '%s' AND %s`, to, set, from, where), args...)
	if err != nil {
		return false, fmt.Errorf("oauth: %s to %s: %w", from, to, err)
	}
	return tag.RowsAffected() == 1, nil
}

func isCode(err error, code string) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == code
}

func (s *Store) RegisterClient(ctx context.Context, name string, redirectURIs []string) (*Client, error) {
	// Registration is unauthenticated, so clients that never minted a token and have no live request don't outlive a day.
	if _, err := s.pool.Exec(ctx, `
DELETE FROM oauth_clients c
WHERE c.created_at < now() - make_interval(secs => $1)
  AND NOT EXISTS (SELECT 1 FROM mcp_tokens t WHERE t.client_id = c.client_id)
  AND NOT EXISTS (SELECT 1 FROM oauth_requests r WHERE r.client_id = c.client_id AND r.expires_at > now())`, purgeAfter.Seconds()); err != nil {
		return nil, fmt.Errorf("oauth: purge clients: %w", err)
	}
	suffix, err := randomToken(18)
	if err != nil {
		return nil, err
	}
	c := Client{ID: clientIDPrefix + suffix, Name: name, RedirectURIs: redirectURIs}
	err = s.pool.QueryRow(ctx, `
INSERT INTO oauth_clients (client_id, client_name, redirect_uris) VALUES ($1, $2, $3)
RETURNING created_at`, c.ID, c.Name, c.RedirectURIs).Scan(&c.CreatedAt)
	if err != nil {
		return nil, fmt.Errorf("oauth: register client: %w", err)
	}
	return &c, nil
}

func (s *Store) Client(ctx context.Context, id string) (*Client, error) {
	c := Client{ID: id}
	err := s.pool.QueryRow(ctx, `
SELECT client_name, redirect_uris, created_at FROM oauth_clients WHERE client_id = $1`, id).
		Scan(&c.Name, &c.RedirectURIs, &c.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("oauth: load client: %w", err)
	}
	return &c, nil
}

// CreateRequest returns the browser secret once; only its hash is stored.
func (s *Store) CreateRequest(ctx context.Context, client *Client, redirectURI, challenge, state, scope string) (*Request, string, error) {
	if _, err := s.pool.Exec(ctx, `DELETE FROM oauth_requests WHERE expires_at < now() - make_interval(secs => $1)`, purgeAfter.Seconds()); err != nil {
		return nil, "", fmt.Errorf("oauth: purge requests: %w", err)
	}
	secret, err := randomToken(32)
	if err != nil {
		return nil, "", err
	}
	// A user-code collision needs two live requests among 32^8 codes; a few retries make it a non-event.
	for range 5 {
		userCode, err := newUserCode()
		if err != nil {
			return nil, "", err
		}
		req := Request{
			UserCode: userCode, ClientID: client.ID, ClientName: client.Name, RedirectURI: redirectURI,
			CodeChallenge: challenge, State: state, Status: StatusPending, browserSecretHash: hashSecret(secret),
		}
		err = s.pool.QueryRow(ctx, `
INSERT INTO oauth_requests (id, user_code, client_id, redirect_uri, code_challenge, state, scope, browser_secret_hash, status, expires_at)
VALUES (gen_random_uuid(), $1, $2, $3, $4, NULLIF($5, ''), NULLIF($6, ''), $7, $8, now() + make_interval(secs => $9))
RETURNING id, created_at, expires_at`,
			userCode, client.ID, redirectURI, challenge, state, scope, req.browserSecretHash, StatusPending, requestTTL.Seconds()).
			Scan(&req.ID, &req.CreatedAt, &req.ExpiresAt)
		if isCode(err, pgerrcode.UniqueViolation) {
			continue
		}
		if err != nil {
			return nil, "", fmt.Errorf("oauth: create request: %w", err)
		}
		return &req, secret, nil
	}
	return nil, "", errors.New("oauth: could not allocate a user code")
}

const requestColumns = `r.id, r.user_code, r.client_id, c.client_name, r.redirect_uri, r.code_challenge,
  COALESCE(r.state, ''), r.status, r.code_hash IS NOT NULL, r.created_at, r.expires_at, r.expires_at <= now(), r.browser_secret_hash`

const requestFrom = ` FROM oauth_requests r JOIN oauth_clients c USING (client_id) `

func scanRequest(row pgx.Row) (*Request, error) {
	var r Request
	err := row.Scan(&r.ID, &r.UserCode, &r.ClientID, &r.ClientName, &r.RedirectURI, &r.CodeChallenge,
		&r.State, &r.Status, &r.CodeIssued, &r.CreatedAt, &r.ExpiresAt, &r.Expired, &r.browserSecretHash)
	if errors.Is(err, pgx.ErrNoRows) || isCode(err, pgerrcode.InvalidTextRepresentation) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("oauth: load request: %w", err)
	}
	return &r, nil
}

// RequestForBrowser answers only the browser that started the request, proven by its cookie secret.
func (s *Store) RequestForBrowser(ctx context.Context, id, browserSecret string) (*Request, error) {
	r, err := scanRequest(s.pool.QueryRow(ctx, `SELECT `+requestColumns+requestFrom+`WHERE r.id = $1`, id))
	if err != nil {
		return nil, err
	}
	if !secretMatches(browserSecret, r.browserSecretHash) {
		return nil, ErrNotFound
	}
	return r, nil
}

// IssueCode hands out the authorization code exactly once; ok is false when it was already issued or the window closed.
func (s *Store) IssueCode(ctx context.Context, id string) (code string, ok bool, err error) {
	code, err = randomToken(32)
	if err != nil {
		return "", false, err
	}
	tag, err := s.pool.Exec(ctx, `
UPDATE oauth_requests SET code_hash = $2, code_expires_at = now() + make_interval(secs => $3)
WHERE id = $1 AND status = $4 AND code_hash IS NULL AND expires_at > now() - make_interval(secs => $5)`,
		id, hashSecret(code), codeTTL.Seconds(), StatusApproved, issueGrace.Seconds())
	if err != nil {
		return "", false, fmt.Errorf("oauth: issue code: %w", err)
	}
	return code, tag.RowsAffected() == 1, nil
}

// PendingByUserCode is what the app shows before the runner decides.
func (s *Store) PendingByUserCode(ctx context.Context, userCode string) (*Request, error) {
	return scanRequest(s.pool.QueryRow(ctx, `SELECT `+requestColumns+requestFrom+
		`WHERE r.user_code = $1 AND r.status = $2 AND r.expires_at > now()`, userCode, StatusPending))
}

func (s *Store) Approve(ctx context.Context, userCode, userID string) error {
	ok, err := advance(ctx, s.pool, StatusPending, StatusApproved, `, user_id = $2`,
		`user_code = $1 AND expires_at > now()`, userCode, userID)
	return decided(ok, err)
}

func (s *Store) Deny(ctx context.Context, userCode string) error {
	ok, err := advance(ctx, s.pool, StatusPending, StatusDenied, ``,
		`user_code = $1 AND expires_at > now()`, userCode)
	return decided(ok, err)
}

func decided(ok bool, err error) error {
	if err != nil {
		return err
	}
	if !ok {
		return ErrNotFound
	}
	return nil
}

// Exchange trades a code for an access token; a second use of the same code revokes the token it minted.
func (s *Store) Exchange(ctx context.Context, code, clientID, redirectURI, verifier string) (string, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return "", fmt.Errorf("oauth: begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var (
		id, reqClientID, reqRedirectURI, challenge, name string
		status                                           Status
		userID, tokenID                                  *string
		live                                             bool
	)
	// The row lock serializes concurrent exchanges of one code, so only the first can mint.
	err = tx.QueryRow(ctx, `
SELECT r.id, r.status, r.client_id, r.redirect_uri, r.code_challenge, r.user_id::text, r.token_id::text,
  r.code_expires_at > now(), c.client_name`+requestFrom+`WHERE r.code_hash = $1 FOR UPDATE OF r`, hashSecret(code)).
		Scan(&id, &status, &reqClientID, &reqRedirectURI, &challenge, &userID, &tokenID, &live, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrInvalidGrant
	}
	if err != nil {
		return "", fmt.Errorf("oauth: load code: %w", err)
	}

	if status == StatusExchanged {
		if tokenID != nil {
			if err := s.tokens.RevokeTx(ctx, tx, *tokenID); err != nil {
				return "", err
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return "", fmt.Errorf("oauth: commit revoke: %w", err)
		}
		return "", ErrCodeReplayed
	}
	if !live || userID == nil || reqClientID != clientID || reqRedirectURI != redirectURI || !verifyPKCE(verifier, challenge) {
		return "", ErrInvalidGrant
	}

	tok, secret, err := s.tokens.CreateOAuthTx(ctx, tx, *userID, truncateRunes(name, mcptokens.MaxNameLength), clientID)
	if errors.Is(err, mcptokens.ErrLimitReached) {
		return "", ErrTokenLimit
	}
	if err != nil {
		return "", err
	}
	ok, err := advance(ctx, tx, StatusApproved, StatusExchanged, `, token_id = $2`,
		`id = $1 AND code_expires_at > now()`, id, tok.ID)
	if err != nil {
		return "", err
	}
	if !ok {
		return "", ErrInvalidGrant
	}
	if err := tx.Commit(ctx); err != nil {
		return "", fmt.Errorf("oauth: commit exchange: %w", err)
	}
	return secret, nil
}
