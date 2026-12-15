package oauth

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/auth"
)

// AppRoutes mounts the approval endpoints the mobile app calls; the caller wraps them in Firebase auth.
func (h *Handler) AppRoutes(r chi.Router) {
	r.Get("/oauth/requests/{userCode}", h.lookup)
	r.Post("/oauth/requests/{userCode}/approve", h.approve)
	r.Post("/oauth/requests/{userCode}/deny", h.deny)
}

type appError struct {
	Error string `json:"error"`
}

type pendingResponse struct {
	ClientName   string `json:"clientName"`
	RedirectHost string `json:"redirectHost"`
	CreatedAt    string `json:"createdAt"`
	ExpiresAt    string `json:"expiresAt"`
	Status       Status `json:"status"`
}

type decisionResponse struct {
	Status Status `json:"status"`
}

func notFound(w http.ResponseWriter) {
	writeJSON(w, http.StatusNotFound, appError{Error: "no pending connection for that code"})
}

// userAndCode resolves the signed-in runner and the typed code, writing the error response itself.
func (h *Handler) userAndCode(w http.ResponseWriter, r *http.Request) (userID, userCode string, ok bool) {
	vt, authed := auth.FromContext(r.Context())
	if !authed {
		writeJSON(w, http.StatusUnauthorized, appError{Error: "missing authentication"})
		return "", "", false
	}
	user, err := h.Users.FindByFirebaseUID(r.Context(), vt.UID)
	if err != nil {
		h.Log.ErrorContext(r.Context(), "oauth: load user", "err", err)
		writeJSON(w, http.StatusInternalServerError, appError{Error: "failed to load user"})
		return "", "", false
	}
	if user == nil {
		writeJSON(w, http.StatusNotFound, appError{Error: "user not provisioned"})
		return "", "", false
	}
	userCode, valid := NormalizeUserCode(chi.URLParam(r, "userCode"))
	if !valid {
		notFound(w)
		return "", "", false
	}
	return user.ID, userCode, true
}

func (h *Handler) lookup(w http.ResponseWriter, r *http.Request) {
	_, userCode, ok := h.userAndCode(w, r)
	if !ok {
		return
	}
	req, err := h.Store.PendingByUserCode(r.Context(), userCode)
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		h.Log.ErrorContext(r.Context(), "oauth: lookup", "err", err)
		writeJSON(w, http.StatusInternalServerError, appError{Error: "failed to load connection"})
		return
	}
	writeJSON(w, http.StatusOK, pendingResponse{
		ClientName:   req.ClientName,
		RedirectHost: redirectHost(req.RedirectURI),
		CreatedAt:    req.CreatedAt.UTC().Format(time.RFC3339),
		ExpiresAt:    req.ExpiresAt.UTC().Format(time.RFC3339),
		Status:       req.Status,
	})
}

func (h *Handler) approve(w http.ResponseWriter, r *http.Request) {
	userID, userCode, ok := h.userAndCode(w, r)
	if !ok {
		return
	}
	h.decide(w, r, StatusApproved, h.Store.Approve(r.Context(), userCode, userID))
}

func (h *Handler) deny(w http.ResponseWriter, r *http.Request) {
	_, userCode, ok := h.userAndCode(w, r)
	if !ok {
		return
	}
	h.decide(w, r, StatusDenied, h.Store.Deny(r.Context(), userCode))
}

func (h *Handler) decide(w http.ResponseWriter, r *http.Request, to Status, err error) {
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		h.Log.ErrorContext(r.Context(), "oauth: decide", "to", to, "err", err)
		writeJSON(w, http.StatusInternalServerError, appError{Error: "failed to record decision"})
		return
	}
	writeJSON(w, http.StatusOK, decisionResponse{Status: to})
}
