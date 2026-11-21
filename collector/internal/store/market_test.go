package store

import (
	"context"
	"os"
	"testing"
	"time"

	"albion-companion/collector/internal/aodp"
	"github.com/jackc/pgx/v5/pgxpool"
)

// marketStore returns a store on TEST_DATABASE_URL with items GO_A/GO_B, locations GoCity/GoTown and no prices.
func marketStore(t *testing.T) (*Store, *pgxpool.Pool) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	for _, q := range []string{
		`TRUNCATE price_snapshots, price_history, watchlist`,
		`INSERT INTO items (item_id, tier, names, search_names) VALUES
		  ('GO_A', 4, '{"en":"a","fr":"a"}', '{"en":"a","fr":"a"}'), ('GO_B', 4, '{"en":"b","fr":"b"}', '{"en":"b","fr":"b"}')
		  ON CONFLICT DO NOTHING`,
		`INSERT INTO locations (location_id, names, is_crafting_city) VALUES
		  ('GoCity', '{"en":"c","fr":"c"}', true), ('GoTown', '{"en":"t","fr":"t"}', true) ON CONFLICT DO NOTHING`,
	} {
		if _, err := pool.Exec(ctx, q); err != nil {
			t.Fatal(err)
		}
	}
	return New(pool), pool
}

func ptr[T any](v T) *T { return &v }

func TestWatchlistAndLocations(t *testing.T) {
	s, pool := marketStore(t)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `INSERT INTO watchlist (item_id, location_id, priority) VALUES
	  ('GO_A', 'GoCity', 'low'), ('GO_A', 'GoTown', 'high'), ('GO_B', 'GoCity', 'normal'), ('GO_B', 'GoTown', 'low')`); err != nil {
		t.Fatal(err)
	}
	w, err := s.Watchlist(ctx)
	if err != nil || len(w) != 2 || w[0] != (WatchItem{"GO_A", "high"}) || w[1] != (WatchItem{"GO_B", "normal"}) {
		t.Fatalf("watchlist=%v err=%v", w, err)
	}
	locs, err := s.Locations(ctx)
	if err != nil {
		t.Fatal(err)
	}
	has := map[string]bool{}
	for _, l := range locs {
		has[l] = true
	}
	if !has["GoCity"] || !has["GoTown"] {
		t.Fatalf("locations=%v", locs)
	}
}

func TestInsertSnapshotsOnlyWhenDatesChange(t *testing.T) {
	s, pool := marketStore(t)
	ctx := context.Background()
	d1 := time.Date(2026, 11, 20, 10, 0, 0, 0, time.UTC)
	prices := []aodp.Price{
		{ItemID: "GO_A", Location: "GoCity", Quality: 1, SellPriceMin: ptr(int64(10)), SellPriceMinDate: &d1},
		{ItemID: "GO_A", Location: "GoTown", Quality: 2},
		{ItemID: "GO_A", Location: "GoTown", Quality: 2}, // duplicate in one batch
	}
	t1 := time.Date(2026, 11, 21, 0, 0, 0, 0, time.UTC)
	if n, err := s.InsertSnapshots(ctx, "europe", t1, prices); err != nil || n != 2 {
		t.Fatalf("first n=%d err=%v", n, err)
	}
	if n, err := s.InsertSnapshots(ctx, "europe", t1.Add(time.Minute), prices); err != nil || n != 0 {
		t.Fatalf("same dates n=%d err=%v", n, err)
	}
	if n, err := s.InsertSnapshots(ctx, "west", t1.Add(time.Minute), prices[:1]); err != nil || n != 1 {
		t.Fatalf("other server n=%d err=%v", n, err)
	}
	d2 := d1.Add(time.Hour)
	prices[0].SellPriceMinDate = &d2
	if n, err := s.InsertSnapshots(ctx, "europe", t1.Add(2*time.Minute), prices); err != nil || n != 1 {
		t.Fatalf("newer date n=%d err=%v", n, err)
	}
	// Back to the old date: compared with the latest row only, so it is new again.
	prices[0].SellPriceMinDate = &d1
	if n, err := s.InsertSnapshots(ctx, "europe", t1.Add(3*time.Minute), prices); err != nil || n != 1 {
		t.Fatalf("old date again n=%d err=%v", n, err)
	}
	var nulls int
	pool.QueryRow(ctx, `SELECT count(*) FROM price_snapshots WHERE location_id = 'GoTown' AND sell_price_min IS NULL AND sell_price_min_date IS NULL`).Scan(&nulls)
	if nulls != 1 {
		t.Fatalf("null row count %d", nulls)
	}
	if n, err := s.InsertSnapshots(ctx, "europe", t1, nil); err != nil || n != 0 {
		t.Fatalf("empty n=%d err=%v", n, err)
	}
}

func TestUpsertHistory(t *testing.T) {
	s, _ := marketStore(t)
	ctx := context.Background()
	ts := time.Date(2026, 11, 19, 0, 0, 0, 0, time.UTC)
	pts := []aodp.HistoryPoint{
		{ItemID: "GO_A", Location: "GoCity", Quality: 1, Scale: 1, TS: ts, AvgPrice: ptr(int64(100)), ItemCount: ptr(int64(3))},
		{ItemID: "GO_A", Location: "GoCity", Quality: 1, Scale: 6, TS: ts, AvgPrice: ptr(int64(100)), ItemCount: ptr(int64(3))},
		{ItemID: "GO_A", Location: "GoCity", Quality: 1, Scale: 6, TS: ts, AvgPrice: ptr(int64(100)), ItemCount: ptr(int64(3))},
		{ItemID: "GO_B", Location: "GoTown", Quality: 2, Scale: 24, TS: ts},
	}
	if n, err := s.UpsertHistory(ctx, "europe", pts); err != nil || n != 3 {
		t.Fatalf("first n=%d err=%v", n, err)
	}
	if n, err := s.UpsertHistory(ctx, "europe", pts); err != nil || n != 0 {
		t.Fatalf("again n=%d err=%v", n, err)
	}
	pts[0].ItemCount = ptr(int64(4))
	if n, err := s.UpsertHistory(ctx, "europe", pts); err != nil || n != 1 {
		t.Fatalf("changed n=%d err=%v", n, err)
	}
}
