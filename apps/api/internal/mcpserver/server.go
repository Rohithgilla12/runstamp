// Package mcpserver serves a runner's own data, read-only, to their AI agents over MCP.
package mcpserver

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/modelcontextprotocol/go-sdk/auth"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/Rohithgilla12/runstamp/apps/api/internal/mcptokens"
)

const instructions = `Runstamp collects a runner's activities from Strava and Apple Health and turns them into stats, stamps, and share cards. These tools read the connected runner's own data.
All units are metric: distances in km or m, durations in seconds, pace in seconds per km, heart rate in bpm. Timestamps are ISO 8601 in UTC; dates are YYYY-MM-DD in UTC.
All tools are read-only. Routes and GPS coordinates are never returned; cities and countries are.`

// userError reaches the agent verbatim; other errors are logged and reported generically.
type userError string

func (e userError) Error() string { return string(e) }

func userIDFrom(req *mcp.CallToolRequest) (string, error) {
	if req.Extra == nil || req.Extra.TokenInfo == nil || req.Extra.TokenInfo.UserID == "" {
		return "", errors.New("mcpserver: request carries no user")
	}
	return req.Extra.TokenInfo.UserID, nil
}

func addTool[In, Out any](s *mcp.Server, log *slog.Logger, name, title, description string, fn func(ctx context.Context, userID string, in In) (Out, error)) {
	closedWorld := false
	tool := &mcp.Tool{
		Name:        name,
		Description: description,
		Annotations: &mcp.ToolAnnotations{Title: title, ReadOnlyHint: true, IdempotentHint: true, OpenWorldHint: &closedWorld},
	}
	mcp.AddTool(s, tool, func(ctx context.Context, req *mcp.CallToolRequest, in In) (*mcp.CallToolResult, Out, error) {
		var zero Out
		userID, err := userIDFrom(req)
		if err != nil {
			return nil, zero, err
		}
		out, err := fn(ctx, userID, in)
		var ue userError
		if errors.As(err, &ue) {
			return nil, zero, ue
		}
		if err != nil {
			log.ErrorContext(ctx, "mcp tool failed", "tool", name, "user_id", userID, "err", err)
			return nil, zero, fmt.Errorf("%s failed; try again later", name)
		}
		return nil, out, nil
	})
}

func NewServer(pool *pgxpool.Pool, log *slog.Logger) *mcp.Server {
	st := &store{pool: pool}
	s := mcp.NewServer(&mcp.Implementation{Name: "runstamp", Title: "Runstamp", Version: "1.0.0"}, &mcp.ServerOptions{Instructions: instructions})

	addTool(s, log, "get_profile", "Runner profile",
		"The runner's profile and lifetime totals: name, handle, heart-rate settings, birth year, yearly goal, run count, distance, moving time, and first and latest run dates.",
		func(ctx context.Context, userID string, _ noInput) (ProfileOutput, error) {
			return st.profile(ctx, userID)
		})
	addTool(s, log, "list_activities", "List activities",
		"Activities newest first, optionally within a date range, with distance, time, pace, heart rate, elevation, cadence, city, and country. Page with limit and offset; total counts every match.",
		st.listActivities)
	addTool(s, log, "get_activity", "Activity detail",
		"One activity by id with every recorded metric: splits, running dynamics, VO2max, notes, and this run's best efforts at standard distances.",
		func(ctx context.Context, userID string, in GetActivityInput) (ActivityDetail, error) {
			return st.activity(ctx, userID, in.ID)
		})
	addTool(s, log, "get_activity_streams", "Activity time series",
		"Time-aligned, downsampled series for one activity: heart rate, speed and pace, altitude, cadence, power, and running dynamics, whichever were recorded. Each value is the mean of its time bucket.",
		st.streams)
	addTool(s, log, "get_training_summary", "Training summary",
		"Weekly or monthly training volume: runs, distance, moving time, average pace, longest run, and elevation gain per period.",
		func(ctx context.Context, userID string, in TrainingSummaryInput) (TrainingSummaryOutput, error) {
			return st.trainingSummary(ctx, userID, in, time.Now())
		})
	addTool(s, log, "get_personal_records", "Personal records",
		"Fastest effort at 1K, 1 mile, 5K, 10K, half marathon, and marathon, taken from the fastest segment within any run.",
		func(ctx context.Context, userID string, _ noInput) (PersonalRecordsOutput, error) {
			return st.personalRecords(ctx, userID)
		})
	addTool(s, log, "list_stamps", "Earned stamps",
		"Stamps (achievements) the runner has earned, with name, tier, category, and date.",
		func(ctx context.Context, userID string, _ noInput) (StampsOutput, error) {
			return st.stamps(ctx, userID)
		})
	addTool(s, log, "list_places", "Places run",
		"Cities and countries the runner has run in, with run count, total distance, and first and latest run dates.",
		func(ctx context.Context, userID string, _ noInput) (PlacesOutput, error) {
			return st.places(ctx, userID)
		})
	return s
}

// Handler's resourceMetadataURL tells a client without a token where OAuth discovery starts.
func Handler(pool *pgxpool.Pool, tokens *mcptokens.Repo, resourceMetadataURL string, log *slog.Logger) http.Handler {
	srv := NewServer(pool, log)
	h := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return srv }, &mcp.StreamableHTTPOptions{
		Stateless:    true,
		JSONResponse: true,
	})
	verify := func(ctx context.Context, token string, _ *http.Request) (*auth.TokenInfo, error) {
		userID, err := tokens.Resolve(ctx, token)
		if errors.Is(err, mcptokens.ErrNotFound) {
			return nil, auth.ErrInvalidToken
		}
		if err != nil {
			log.ErrorContext(ctx, "mcp: resolve token", "err", err)
			return nil, errors.New("token lookup failed")
		}
		return &auth.TokenInfo{UserID: userID, Scopes: []string{"read"}}, nil
	}
	// Agent tokens live until revoked, so there is no expiration to carry.
	return auth.RequireBearerToken(verify, &auth.RequireBearerTokenOptions{
		ResourceMetadataURL:    resourceMetadataURL,
		Scopes:                 []string{"read"},
		AllowMissingExpiration: true,
	})(h)
}
