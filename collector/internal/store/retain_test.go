package store

import (
	"context"
	"testing"
	"time"
)

func TestRetain(t *testing.T) {
	s, pool := marketStore(t)
	ctx := context.Background()
	now := time.Date(2026, 11, 21, 4, 0, 0, 0, time.UTC)
	hour20 := now.Add(-20 * 24 * time.Hour).Truncate(time.Hour)
	hour2 := now.Add(-2 * 24 * time.Hour).Truncate(time.Hour)
	seed := []time.Time{
		hour20.Add(10 * time.Minute), hour20.Add(20 * time.Minute), hour20.Add(30 * time.Minute), // same hour: keep 30
		hour20.Add(-2*time.Hour + 5*time.Minute), hour20.Add(-4*time.Hour + 5*time.Minute), // alone in their hour
		hour2.Add(10 * time.Minute), hour2.Add(20 * time.Minute), // recent: both kept
		now.Add(-395 * 24 * time.Hour), // older than 12 months: gone
	}
	for _, at := range seed {
		for _, server := range []string{"europe", "west"} {
			if _, err := pool.Exec(ctx, `INSERT INTO price_snapshots (item_id, location_id, quality, server, fetched_at)
VALUES ('GO_A', 'GoCity', 1, $1, $2)`, server, at); err != nil {
				t.Fatal(err)
			}
		}
	}
	deleted, err := s.Retain(ctx, now)
	if err != nil {
		t.Fatal(err)
	}
	if deleted != 6 {
		t.Fatalf("deleted %d rows, want 6 (3 per server)", deleted)
	}
	want := []time.Time{seed[4], seed[3], seed[2], seed[5], seed[6]}
	for _, server := range []string{"europe", "west"} {
		rows, err := pool.Query(ctx, `SELECT fetched_at FROM price_snapshots WHERE server = $1 ORDER BY fetched_at`, server)
		if err != nil {
			t.Fatal(err)
		}
		var got []time.Time
		for rows.Next() {
			var at time.Time
			if err := rows.Scan(&at); err != nil {
				t.Fatal(err)
			}
			got = append(got, at)
		}
		if len(got) != len(want) {
			t.Fatalf("%s: got %v, want %v", server, got, want)
		}
		for i := range want {
			if !got[i].Equal(want[i]) {
				t.Fatalf("%s: got %v, want %v", server, got, want)
			}
		}
	}
	if again, err := s.Retain(ctx, now); err != nil || again != 0 {
		t.Fatalf("second run deleted %d (err %v), want 0", again, err)
	}
}
