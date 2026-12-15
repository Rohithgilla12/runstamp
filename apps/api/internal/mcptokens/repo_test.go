package mcptokens

import (
	"context"
	"encoding/base64"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestNewSecretFormat(t *testing.T) {
	a, err := newSecret()
	if err != nil {
		t.Fatal(err)
	}
	b, _ := newSecret()
	if a == b {
		t.Fatal("two secrets are equal")
	}
	body, ok := strings.CutPrefix(a, "rsk_")
	if !ok {
		t.Fatalf("secret %q lacks rsk_ prefix", a)
	}
	raw, err := base64.RawURLEncoding.DecodeString(body)
	if err != nil || len(raw) != 32 {
		t.Fatalf("secret body decodes to %d bytes (err %v); want 32", len(raw), err)
	}
}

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

func TestRepoLifecycle(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	repo := NewRepo(pool)
	alice := seedUser(t, pool, "mcptokens-test-alice")
	bob := seedUser(t, pool, "mcptokens-test-bob")

	tok, secret, err := repo.Create(ctx, alice, "Claude Desktop")
	if err != nil {
		t.Fatal(err)
	}
	if tok.Prefix != secret[:12] || tok.LastUsedAt != nil || tok.Kind != KindPersonal {
		t.Fatalf("token = %+v; want prefix %q, nil lastUsedAt, kind personal", tok, secret[:12])
	}

	got, err := repo.Resolve(ctx, secret)
	if err != nil || got != alice {
		t.Fatalf("Resolve = %q, %v; want %q", got, err, alice)
	}
	if _, err := repo.Resolve(ctx, secret+"x"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Resolve(tampered) err = %v; want ErrNotFound", err)
	}

	list, err := repo.List(ctx, alice)
	if err != nil || len(list) != 1 || list[0].LastUsedAt == nil {
		t.Fatalf("List = %+v, %v; want one token with lastUsedAt set", list, err)
	}

	if err := repo.Delete(ctx, bob, tok.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Delete by another user err = %v; want ErrNotFound", err)
	}
	if err := repo.Delete(ctx, alice, "not-a-uuid"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Delete(malformed id) err = %v; want ErrNotFound", err)
	}
	if err := repo.Delete(ctx, alice, tok.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.Resolve(ctx, secret); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Resolve after delete err = %v; want ErrNotFound", err)
	}
}

func TestCreateEnforcesCap(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	repo := NewRepo(pool)
	user := seedUser(t, pool, "mcptokens-test-cap")

	for i := range MaxPerUser {
		if _, _, err := repo.Create(ctx, user, "agent"); err != nil {
			t.Fatalf("create %d: %v", i, err)
		}
	}
	if _, _, err := repo.Create(ctx, user, "one too many"); !errors.Is(err, ErrLimitReached) {
		t.Fatalf("create past cap err = %v; want ErrLimitReached", err)
	}
}
