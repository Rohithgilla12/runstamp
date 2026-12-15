package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/auth"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/mcptokens"
	"github.com/Rohithgilla12/runstamp/apps/api/internal/users"
	"github.com/go-chi/chi/v5"
)

// McpTokensHandler lets users mint and revoke the tokens their agents present to /mcp.
type McpTokensHandler struct {
	Tokens        *mcptokens.Repo
	Users         *users.Repo
	PublicBaseURL string
	Log           *slog.Logger
}

type mcpTokenResponse struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	Prefix     string  `json:"prefix"`
	Kind       string  `json:"kind"`
	CreatedAt  string  `json:"createdAt"`
	LastUsedAt *string `json:"lastUsedAt"`
}

type listMcpTokensResponse struct {
	Tokens []mcpTokenResponse `json:"tokens"`
}

type createMcpTokenRequest struct {
	Name string `json:"name"`
}

type createMcpTokenResponse struct {
	Token  mcpTokenResponse `json:"token"`
	Secret string           `json:"secret"`
	McpURL string           `json:"mcpUrl"`
}

func toMcpTokenResponse(t *mcptokens.Token) mcpTokenResponse {
	out := mcpTokenResponse{
		ID:        t.ID,
		Name:      t.Name,
		Prefix:    t.Prefix,
		Kind:      string(t.Kind),
		CreatedAt: t.CreatedAt.UTC().Format(time.RFC3339),
	}
	if t.LastUsedAt != nil {
		s := t.LastUsedAt.UTC().Format(time.RFC3339)
		out.LastUsedAt = &s
	}
	return out
}

func parseTokenName(raw string) (string, bool) {
	name := strings.TrimSpace(raw)
	n := utf8.RuneCountInString(name)
	return name, n >= 1 && n <= mcptokens.MaxNameLength
}

func (h *McpTokensHandler) requireUser(w http.ResponseWriter, r *http.Request) (*users.User, bool) {
	vt, ok := auth.FromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "missing authentication")
		return nil, false
	}
	user, err := h.Users.FindByFirebaseUID(r.Context(), vt.UID)
	if err != nil {
		h.Log.Error("mcp tokens: load user", "err", err)
		writeError(w, http.StatusInternalServerError, "failed to load user")
		return nil, false
	}
	if user == nil {
		writeError(w, http.StatusNotFound, "user not provisioned")
		return nil, false
	}
	return user, true
}

func (h *McpTokensHandler) List(w http.ResponseWriter, r *http.Request) {
	user, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	tokens, err := h.Tokens.List(r.Context(), user.ID)
	if err != nil {
		h.Log.Error("mcp tokens: list", "err", err, "user_id", user.ID)
		writeError(w, http.StatusInternalServerError, "failed to list tokens")
		return
	}
	out := listMcpTokensResponse{Tokens: make([]mcpTokenResponse, 0, len(tokens))}
	for i := range tokens {
		out.Tokens = append(out.Tokens, toMcpTokenResponse(&tokens[i]))
	}
	writeJSON(w, http.StatusOK, out)
}

// Create returns the secret once; only its hash is stored.
func (h *McpTokensHandler) Create(w http.ResponseWriter, r *http.Request) {
	user, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var body createMcpTokenRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json")
		return
	}
	name, valid := parseTokenName(body.Name)
	if !valid {
		writeError(w, http.StatusBadRequest, fmt.Sprintf("name must be 1-%d characters", mcptokens.MaxNameLength))
		return
	}
	tok, secret, err := h.Tokens.Create(r.Context(), user.ID, name)
	if errors.Is(err, mcptokens.ErrLimitReached) {
		writeError(w, http.StatusConflict, fmt.Sprintf("token limit reached (%d); revoke one first", mcptokens.MaxPerUser))
		return
	}
	if err != nil {
		h.Log.Error("mcp tokens: create", "err", err, "user_id", user.ID)
		writeError(w, http.StatusInternalServerError, "failed to create token")
		return
	}
	writeJSON(w, http.StatusCreated, createMcpTokenResponse{
		Token:  toMcpTokenResponse(tok),
		Secret: secret,
		McpURL: strings.TrimRight(h.PublicBaseURL, "/") + "/mcp",
	})
}

func (h *McpTokensHandler) Delete(w http.ResponseWriter, r *http.Request) {
	user, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	err := h.Tokens.Delete(r.Context(), user.ID, chi.URLParam(r, "id"))
	if errors.Is(err, mcptokens.ErrNotFound) {
		writeError(w, http.StatusNotFound, "token not found")
		return
	}
	if err != nil {
		h.Log.Error("mcp tokens: delete", "err", err, "user_id", user.ID)
		writeError(w, http.StatusInternalServerError, "failed to delete token")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
