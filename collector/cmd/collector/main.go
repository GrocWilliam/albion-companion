// Command collector gathers AODP prices into the shared database: a pass every COLLECTOR_PASS_SECONDS until
// COLLECTOR_PASSES passes or SIGTERM/SIGINT (exit 0).
package main

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"albion-companion/collector/internal/aodp"
	"albion-companion/collector/internal/limit"
	"albion-companion/collector/internal/pass"
	"albion-companion/collector/internal/store"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(logger); err != nil {
		logger.Error("collector failed", "error", err.Error())
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	cfg, err := parseConfig(os.Getenv)
	if err != nil {
		return fmt.Errorf("invalid configuration: %w", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()

	pool, err := connect(ctx, cfg.DatabaseURL)
	if err != nil {
		if ctx.Err() != nil {
			return nil
		}
		return fmt.Errorf("database: %w", err)
	}
	defer pool.Close()

	var clock limit.Clock = limit.RealClock{}
	if cfg.ClockScale != 1 {
		clock = &limit.ScaledClock{Factor: cfg.ClockScale}
	}
	logger.Info("collector started", "servers", cfg.Servers, "passSeconds", cfg.PassSeconds, "passes", cfg.Passes)
	client := &aodp.Client{
		BaseURLs: cfg.BaseURLs,
		HTTP:     &http.Client{Timeout: 30 * time.Second},
		Limiter: limit.New(clock, []limit.Window{
			{Span: 60 * time.Second, Count: cfg.MaxRPM},
			{Span: 300 * time.Second, Count: cfg.MaxPer5Min},
		}),
		Clock: clock,
		Log:   logger,
	}
	deps := pass.Deps{Servers: cfg.Servers, Client: client, Store: store.New(pool), Log: logger}
	return pass.Loop(ctx, deps, pass.LoopConfig{Interval: time.Duration(cfg.PassSeconds) * time.Second, Passes: cfg.Passes, Clock: clock})
}

// connect opens the pool and checks it answers, retrying for a few seconds while the database starts.
func connect(ctx context.Context, url string) (*pgxpool.Pool, error) {
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, err
	}
	var last error
	for attempt := 0; attempt < 5; attempt++ {
		if attempt > 0 {
			select {
			case <-ctx.Done():
				pool.Close()
				return nil, ctx.Err()
			case <-time.After(2 * time.Second):
			}
		}
		pctx, cancel := context.WithTimeout(ctx, 5*time.Second)
		last = pool.Ping(pctx)
		cancel()
		if last == nil {
			return pool, nil
		}
	}
	pool.Close()
	return nil, last
}
