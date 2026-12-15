package middleware

import (
	"net/http"

	"github.com/go-chi/cors"
)

// CORS answers open paths for any origin and every other path for allowedOrigins only.
func CORS(allowedOrigins []string, open func(path string) bool) func(http.Handler) http.Handler {
	// The MCP headers let browser-based MCP clients reach /mcp and the discovery documents.
	headers := []string{"Accept", "Authorization", "Content-Type", "Mcp-Protocol-Version", "Mcp-Session-Id"}
	restricted := cors.Handler(cors.Options{
		AllowedOrigins:   allowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "DELETE", "OPTIONS"},
		AllowedHeaders:   headers,
		ExposedHeaders:   []string{"WWW-Authenticate"},
		AllowCredentials: false,
		MaxAge:           300,
	})
	anyOrigin := cors.Handler(cors.Options{
		AllowedOrigins:   []string{"*"},
		AllowedMethods:   []string{"GET", "POST", "OPTIONS"},
		AllowedHeaders:   headers,
		AllowCredentials: false,
		MaxAge:           300,
	})
	return func(next http.Handler) http.Handler {
		closed, opened := restricted(next), anyOrigin(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if open(r.URL.Path) {
				opened.ServeHTTP(w, r)
				return
			}
			closed.ServeHTTP(w, r)
		})
	}
}
