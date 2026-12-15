package oauth

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/mcptokens"
)

const (
	testVerifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	testRedirect = "http://127.0.0.1:53682/callback"
)

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	u := os.Getenv("DATABASE_URL_TEST")
	if u == "" {
		t.Skip("set DATABASE_URL_TEST to run integration tests")
	}
	p, err := pgxpool.New(context.Background(), u)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(p.Close)
	return p
}

func seedUser(t *testing.T, pool *pgxpool.Pool, firebaseUID string) string {
	t.Helper()
	ctx := context.Background()
	_, _ = pool.Exec(ctx, `DELETE FROM users WHERE firebase_uid = $1`, firebaseUID)
	var id string
	if err := pool.QueryRow(ctx, `INSERT INTO users (firebase_uid) VALUES ($1) RETURNING id`, firebaseUID).Scan(&id); err != nil {
		t.Fatalf("seed user: %v", err)
	}
	t.Cleanup(func() { _, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, id) })
	return id
}

type storeFixture struct {
	pool   *pgxpool.Pool
	store  *Store
	tokens *mcptokens.Repo
	client *Client
	user   string
}

func newStoreFixture(t *testing.T, firebaseUID string) storeFixture {
	t.Helper()
	pool := testPool(t)
	tokens := mcptokens.NewRepo(pool)
	store := NewStore(pool, tokens)
	client, err := store.RegisterClient(context.Background(), "Test Agent", []string{testRedirect})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM oauth_clients WHERE client_id = $1`, client.ID)
	})
	return storeFixture{pool: pool, store: store, tokens: tokens, client: client, user: seedUser(t, pool, firebaseUID)}
}

func (f storeFixture) pending(t *testing.T) *Request {
	t.Helper()
	req, _, err := f.store.CreateRequest(context.Background(), f.client, testRedirect, s256(testVerifier), "st", Scope)
	if err != nil {
		t.Fatal(err)
	}
	return req
}

// approvedCode walks a fresh request to the point where the browser holds an authorization code.
func (f storeFixture) approvedCode(t *testing.T) (*Request, string) {
	t.Helper()
	ctx := context.Background()
	req := f.pending(t)
	if err := f.store.Approve(ctx, req.UserCode, f.user); err != nil {
		t.Fatal(err)
	}
	code, ok, err := f.store.IssueCode(ctx, req.ID)
	if err != nil || !ok {
		t.Fatalf("IssueCode = ok %v, err %v; want a code", ok, err)
	}
	return req, code
}

func (f storeFixture) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := f.pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("exec %q: %v", sql, err)
	}
}

func (f storeFixture) tokenCount(t *testing.T) int {
	t.Helper()
	list, err := f.tokens.List(context.Background(), f.user)
	if err != nil {
		t.Fatal(err)
	}
	return len(list)
}

func TestDecisionIsFinal(t *testing.T) {
	f := newStoreFixture(t, "oauth-test-decision")
	ctx := context.Background()

	approved := f.pending(t)
	if err := f.store.Approve(ctx, approved.UserCode, f.user); err != nil {
		t.Fatal(err)
	}
	if err := f.store.Approve(ctx, approved.UserCode, f.user); !errors.Is(err, ErrNotFound) {
		t.Errorf("second Approve err = %v; want ErrNotFound", err)
	}
	if err := f.store.Deny(ctx, approved.UserCode); !errors.Is(err, ErrNotFound) {
		t.Errorf("Deny after Approve err = %v; want ErrNotFound", err)
	}
	if _, err := f.store.PendingByUserCode(ctx, approved.UserCode); !errors.Is(err, ErrNotFound) {
		t.Errorf("lookup of an approved request err = %v; want ErrNotFound", err)
	}

	denied := f.pending(t)
	if err := f.store.Deny(ctx, denied.UserCode); err != nil {
		t.Fatal(err)
	}
	if err := f.store.Approve(ctx, denied.UserCode, f.user); !errors.Is(err, ErrNotFound) {
		t.Errorf("Approve after Deny err = %v; want ErrNotFound", err)
	}
	if _, ok, err := f.store.IssueCode(ctx, denied.ID); ok || err != nil {
		t.Errorf("IssueCode on a denied request = ok %v, err %v; want no code", ok, err)
	}
}

func TestExpiredRequestCannotBeDecided(t *testing.T) {
	f := newStoreFixture(t, "oauth-test-expired-request")
	ctx := context.Background()
	req := f.pending(t)
	f.exec(t, `UPDATE oauth_requests SET expires_at = now() - interval '1 second' WHERE id = $1`, req.ID)

	if _, err := f.store.PendingByUserCode(ctx, req.UserCode); !errors.Is(err, ErrNotFound) {
		t.Errorf("lookup err = %v; want ErrNotFound", err)
	}
	if err := f.store.Approve(ctx, req.UserCode, f.user); !errors.Is(err, ErrNotFound) {
		t.Errorf("Approve err = %v; want ErrNotFound", err)
	}
	if err := f.store.Deny(ctx, req.UserCode); !errors.Is(err, ErrNotFound) {
		t.Errorf("Deny err = %v; want ErrNotFound", err)
	}
}

func TestExchangeMintsOneOAuthToken(t *testing.T) {
	f := newStoreFixture(t, "oauth-test-exchange")
	ctx := context.Background()
	req, code := f.approvedCode(t)

	if _, ok, err := f.store.IssueCode(ctx, req.ID); ok || err != nil {
		t.Fatalf("second IssueCode = ok %v, err %v; want no second code", ok, err)
	}

	mismatches := map[string][3]string{
		"wrong client":   {"rsc_someone_else", testRedirect, testVerifier},
		"wrong redirect": {f.client.ID, "http://127.0.0.1:1/callback", testVerifier},
		"wrong verifier": {f.client.ID, testRedirect, strings.Repeat("x", 43)},
	}
	for name, m := range mismatches {
		if _, err := f.store.Exchange(ctx, code, m[0], m[1], m[2]); !errors.Is(err, ErrInvalidGrant) {
			t.Errorf("%s: Exchange err = %v; want ErrInvalidGrant", name, err)
		}
	}
	if _, err := f.store.Exchange(ctx, "no-such-code", f.client.ID, testRedirect, testVerifier); !errors.Is(err, ErrInvalidGrant) {
		t.Errorf("unknown code err = %v; want ErrInvalidGrant", err)
	}
	if n := f.tokenCount(t); n != 0 {
		t.Fatalf("failed exchanges minted %d tokens; want 0", n)
	}

	secret, err := f.store.Exchange(ctx, code, f.client.ID, testRedirect, testVerifier)
	if err != nil {
		t.Fatal(err)
	}
	if got, err := f.tokens.Resolve(ctx, secret); err != nil || got != f.user {
		t.Fatalf("Resolve(access token) = %q, %v; want the approving user %q", got, err, f.user)
	}
	list, _ := f.tokens.List(ctx, f.user)
	if len(list) != 1 || list[0].Kind != mcptokens.KindOAuth || list[0].Name != "Test Agent" {
		t.Fatalf("tokens = %+v; want one oauth token named after the client", list)
	}
}

func TestCodeReplayRevokesToken(t *testing.T) {
	f := newStoreFixture(t, "oauth-test-replay")
	ctx := context.Background()
	_, code := f.approvedCode(t)
	secret, err := f.store.Exchange(ctx, code, f.client.ID, testRedirect, testVerifier)
	if err != nil {
		t.Fatal(err)
	}

	// The replay carries the wrong verifier: holding the code alone must be enough to trigger revocation.
	if _, err := f.store.Exchange(ctx, code, f.client.ID, testRedirect, strings.Repeat("x", 43)); !errors.Is(err, ErrCodeReplayed) {
		t.Fatalf("replay err = %v; want ErrCodeReplayed", err)
	}
	if _, err := f.tokens.Resolve(ctx, secret); !errors.Is(err, mcptokens.ErrNotFound) {
		t.Fatalf("Resolve after replay err = %v; want the token revoked", err)
	}
	if _, err := f.store.Exchange(ctx, code, f.client.ID, testRedirect, testVerifier); !errors.Is(err, ErrCodeReplayed) {
		t.Fatalf("third use err = %v; want ErrCodeReplayed", err)
	}
}

func TestExpiredCodeFails(t *testing.T) {
	f := newStoreFixture(t, "oauth-test-expired-code")
	ctx := context.Background()
	req, code := f.approvedCode(t)
	f.exec(t, `UPDATE oauth_requests SET code_expires_at = now() - interval '1 second' WHERE id = $1`, req.ID)

	if _, err := f.store.Exchange(ctx, code, f.client.ID, testRedirect, testVerifier); !errors.Is(err, ErrInvalidGrant) {
		t.Fatalf("Exchange err = %v; want ErrInvalidGrant", err)
	}
	if n := f.tokenCount(t); n != 0 {
		t.Fatalf("expired code minted %d tokens; want 0", n)
	}
}

func TestExchangeGuardRejectsDeniedRequest(t *testing.T) {
	f := newStoreFixture(t, "oauth-test-denied-exchange")
	ctx := context.Background()
	req := f.pending(t)
	if err := f.store.Deny(ctx, req.UserCode); err != nil {
		t.Fatal(err)
	}
	// Forge what the lifecycle never produces, a denied row holding a live code, to prove the guard and not the absence of a code stops it.
	f.exec(t, `UPDATE oauth_requests SET code_hash = $2, code_expires_at = now() + interval '1 minute', user_id = $3 WHERE id = $1`,
		req.ID, hashSecret("forged-code"), f.user)

	if _, err := f.store.Exchange(ctx, "forged-code", f.client.ID, testRedirect, testVerifier); !errors.Is(err, ErrInvalidGrant) {
		t.Fatalf("Exchange on a denied request err = %v; want ErrInvalidGrant", err)
	}
	if n := f.tokenCount(t); n != 0 {
		t.Fatalf("denied request minted %d tokens; want 0", n)
	}
	if _, err := advance(ctx, f.pool, StatusDenied, StatusExchanged, ``, `id = $1`, req.ID); !errors.Is(err, errIllegalAdvance) {
		t.Fatalf("advance denied to exchanged err = %v; want errIllegalAdvance", err)
	}
}

func TestExchangeAtTokenCap(t *testing.T) {
	f := newStoreFixture(t, "oauth-test-cap")
	ctx := context.Background()
	for range mcptokens.MaxPerUser {
		if _, _, err := f.tokens.Create(ctx, f.user, "personal"); err != nil {
			t.Fatal(err)
		}
	}
	_, code := f.approvedCode(t)
	if _, err := f.store.Exchange(ctx, code, f.client.ID, testRedirect, testVerifier); !errors.Is(err, ErrTokenLimit) {
		t.Fatalf("Exchange at the cap err = %v; want ErrTokenLimit", err)
	}
	if n := f.tokenCount(t); n != mcptokens.MaxPerUser {
		t.Fatalf("token count = %d; want %d", n, mcptokens.MaxPerUser)
	}
}

func TestCreateRequestPurgesLongExpired(t *testing.T) {
	f := newStoreFixture(t, "oauth-test-purge")
	stale, recent := f.pending(t), f.pending(t)
	f.exec(t, `UPDATE oauth_requests SET expires_at = now() - interval '25 hours' WHERE id = $1`, stale.ID)
	f.exec(t, `UPDATE oauth_requests SET expires_at = now() - interval '23 hours' WHERE id = $1`, recent.ID)
	f.pending(t)

	var ids []string
	rows, err := f.pool.Query(context.Background(), `SELECT id::text FROM oauth_requests WHERE id IN ($1, $2)`, stale.ID, recent.ID)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	if len(ids) != 1 || ids[0] != recent.ID {
		t.Fatalf("surviving requests = %v; want only the one expired under a day ago (%s)", ids, recent.ID)
	}
}

func TestRegisterClientPurgesAbandonedClients(t *testing.T) {
	f := newStoreFixture(t, "oauth-test-client-purge")
	ctx := context.Background()
	reg := func(name string) *Client {
		c, err := f.store.RegisterClient(ctx, name, []string{testRedirect})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			_, _ = f.pool.Exec(context.Background(), `DELETE FROM oauth_clients WHERE client_id = $1`, c.ID)
		})
		return c
	}
	abandoned, withToken, inFlight := reg("Abandoned"), reg("Has token"), reg("In flight")
	f.exec(t, `UPDATE oauth_clients SET created_at = now() - interval '25 hours' WHERE client_id = ANY($1)`,
		[]string{abandoned.ID, withToken.ID, inFlight.ID})
	f.exec(t, `INSERT INTO mcp_tokens (user_id, name, token_hash, token_prefix, kind, client_id) VALUES ($1, 'x', $2, 'rsk_x', 'oauth', $3)`,
		f.user, []byte("purge-test-hash"), withToken.ID)
	if _, _, err := f.store.CreateRequest(ctx, inFlight, testRedirect, s256(testVerifier), "", Scope); err != nil {
		t.Fatal(err)
	}

	reg("Trigger")

	if _, err := f.store.Client(ctx, abandoned.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("abandoned client err = %v; want it purged", err)
	}
	for _, c := range []*Client{withToken, inFlight} {
		if _, err := f.store.Client(ctx, c.ID); err != nil {
			t.Errorf("client %q purged: %v; want it kept", c.Name, err)
		}
	}
}
