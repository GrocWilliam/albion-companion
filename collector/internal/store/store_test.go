package store

import (
	"context"
	"os"
	"testing"
	"time"

	"albion-companion/collector/internal/aodp"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestUpsertGoldAndRun(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	pool.Exec(ctx, `DELETE FROM gold_prices`)
	pool.Exec(ctx, `DELETE FROM data_runs WHERE kind = 'collector'`)
	s := New(pool)
	pts := []aodp.GoldPoint{{TS: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), Price: 10}, {TS: time.Date(2026, 1, 1, 1, 0, 0, 0, time.UTC), Price: 11}}
	if n, err := s.UpsertGold(ctx, "europe", pts); err != nil || n != 2 {
		t.Fatalf("n=%d err=%v", n, err)
	}
	if n, err := s.UpsertGold(ctx, "europe", pts); err != nil || n != 0 {
		t.Fatalf("second n=%d err=%v", n, err)
	}
	pts[0].Price = 12
	if n, _ := s.UpsertGold(ctx, "europe", pts); n != 1 {
		t.Fatalf("changed n=%d", n)
	}
	if err := s.InsertRun(ctx, Stats{Requests: 1, Gold: 2}); err != nil {
		t.Fatal(err)
	}
	var gold int
	if err := pool.QueryRow(ctx, `SELECT (stats->>'gold')::int FROM data_runs WHERE kind='collector'`).Scan(&gold); err != nil || gold != 2 {
		t.Fatalf("gold=%d err=%v", gold, err)
	}
}
