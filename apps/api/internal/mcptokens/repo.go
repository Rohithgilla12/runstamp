// Package mcptokens owns the long-lived personal tokens a user's own MCP clients present.
package mcptokens

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgerrcode"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	MaxPerUser    = 10
	MaxNameLength = 40
	secretPrefix  = "rsk_"
	displayPrefix = 12
)

var (
	ErrNotFound     = errors.New("mcptokens: not found")
	ErrLimitReached = errors.New("mcptokens: token limit reached")
)

type Kind string

const (
	KindPersonal Kind = "personal"
	KindOAuth    Kind = "oauth"
)

type Token struct {
	ID         string
	UserID     string
	Name       string
	Prefix     string
	Kind       Kind
	CreatedAt  time.Time
	LastUsedAt *time.Time
}

type Repo struct {
	pool *pgxpool.Pool
}

func NewRepo(pool *pgxpool.Pool) *Repo {
	return &Repo{pool: pool}
}

func newSecret() (string, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("mcptokens: random: %w", err)
	}
	return secretPrefix + base64.RawURLEncoding.EncodeToString(buf), nil
}

// hashSecret uses plain SHA-256: a 256-bit random secret gains nothing from a slow hash.
func hashSecret(secret string) []byte {
	sum := sha256.Sum256([]byte(secret))
	return sum[:]
}

const tokenColumns = `id, user_id, name, token_prefix, kind, created_at, last_used_at`

func scanToken(row pgx.Row) (*Token, error) {
	var t Token
	if err := row.Scan(&t.ID, &t.UserID, &t.Name, &t.Prefix, &t.Kind, &t.CreatedAt, &t.LastUsedAt); err != nil {
		return nil, err
	}
	return &t, nil
}

// Create returns the plaintext secret once; only its hash is stored.
func (r *Repo) Create(ctx context.Context, userID, name string) (*Token, string, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, "", fmt.Errorf("mcptokens: begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	t, secret, err := insert(ctx, tx, userID, name, KindPersonal, nil)
	if err != nil {
		return nil, "", err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, "", fmt.Errorf("mcptokens: commit: %w", err)
	}
	return t, secret, nil
}

// CreateOAuthTx mints inside the caller's transaction so the token and the code exchange commit together.
func (r *Repo) CreateOAuthTx(ctx context.Context, tx pgx.Tx, userID, name, clientID string) (*Token, string, error) {
	return insert(ctx, tx, userID, name, KindOAuth, &clientID)
}

// RevokeTx deletes by id alone; the caller has already proven ownership.
func (r *Repo) RevokeTx(ctx context.Context, tx pgx.Tx, id string) error {
	if _, err := tx.Exec(ctx, `DELETE FROM mcp_tokens WHERE id = $1`, id); err != nil {
		return fmt.Errorf("mcptokens: revoke: %w", err)
	}
	return nil
}

func insert(ctx context.Context, tx pgx.Tx, userID, name string, kind Kind, clientID *string) (*Token, string, error) {
	secret, err := newSecret()
	if err != nil {
		return nil, "", err
	}
	// Lock the user row so two concurrent creates can't both pass the cap.
	if _, err := tx.Exec(ctx, `SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, userID); err != nil {
		return nil, "", fmt.Errorf("mcptokens: lock user: %w", err)
	}
	var count int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM mcp_tokens WHERE user_id = $1`, userID).Scan(&count); err != nil {
		return nil, "", fmt.Errorf("mcptokens: count: %w", err)
	}
	if count >= MaxPerUser {
		return nil, "", ErrLimitReached
	}
	t, err := scanToken(tx.QueryRow(ctx, `
INSERT INTO mcp_tokens (user_id, name, token_hash, token_prefix, kind, client_id)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING `+tokenColumns, userID, name, hashSecret(secret), secret[:displayPrefix], kind, clientID))
	if err != nil {
		return nil, "", fmt.Errorf("mcptokens: insert: %w", err)
	}
	return t, secret, nil
}

func (r *Repo) List(ctx context.Context, userID string) ([]Token, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+tokenColumns+` FROM mcp_tokens WHERE user_id = $1 ORDER BY created_at DESC`, userID)
	if err != nil {
		return nil, fmt.Errorf("mcptokens: list: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Token, error) {
		t, err := scanToken(row)
		if err != nil {
			return Token{}, err
		}
		return *t, nil
	})
}

// Delete reports ErrNotFound for foreign ids so they never leak across users.
func (r *Repo) Delete(ctx context.Context, userID, id string) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM mcp_tokens WHERE id = $1 AND user_id = $2`, id, userID)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == pgerrcode.InvalidTextRepresentation {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("mcptokens: delete: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// Resolve writes last_used_at at most once a minute per token.
func (r *Repo) Resolve(ctx context.Context, secret string) (string, error) {
	if !strings.HasPrefix(secret, secretPrefix) {
		return "", ErrNotFound
	}
	var userID string
	err := r.pool.QueryRow(ctx, `
UPDATE mcp_tokens
SET last_used_at = CASE
  WHEN last_used_at IS NULL OR last_used_at < now() - interval '1 minute' THEN now()
  ELSE last_used_at
END
WHERE token_hash = $1
RETURNING user_id`, hashSecret(secret)).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("mcptokens: resolve: %w", err)
	}
	return userID, nil
}
