package pass

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"albion-companion/collector/internal/aodp"
	"albion-companion/collector/internal/limit"
	"albion-companion/collector/internal/store"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestDue(t *testing.T) {
	var high, normal, low []int
	for n := 0; n < 12; n++ {
		if Due("high", n) {
			high = append(high, n)
		}
		if Due("normal", n) {
			normal = append(normal, n)
		}
		if Due("low", n) {
			low = append(low, n)
		}
	}
	if len(high) != 12 || !equal(normal, []int{0, 3, 6, 9}) || !equal(low, []int{0, 6}) {
		t.Fatalf("high=%v normal=%v low=%v", high, normal, low)
	}
}

func equal(a, b []int) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestRetentionDue(t *testing.T) {
	var r retention
	day := time.Date(2026, 11, 21, 0, 0, 0, 0, time.UTC)
	if r.due(day.Add(2*time.Hour + 59*time.Minute)) {
		t.Fatal("due before 03:00 UTC")
	}
	if !r.due(day.Add(3 * time.Hour)) {
		t.Fatal("not due at 03:00 UTC")
	}
	r.done = "2026-11-21"
	if r.due(day.Add(23 * time.Hour)) {
		t.Fatal("due twice on the same UTC date")
	}
	if !r.due(day.Add(27 * time.Hour)) {
		t.Fatal("not due on the next date after 03:00 UTC")
	}
	// 04:30 in UTC+2 is 02:30 UTC: not due.
	if r.due(time.Date(2026, 11, 22, 4, 30, 0, 0, time.FixedZone("x", 2*3600))) {
		t.Fatal("hour must be read in UTC")
	}
}

// TestLoopPacesPassesOnTheClock runs 3 passes on a fake clock (before 03:00 UTC, so no retention) and checks each
// pass starts one interval after the previous one, and that a pass limit stops the loop.
func TestLoopPacesPassesOnTheClock(t *testing.T) {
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
	t0 := time.Date(2026, 1, 1, 1, 0, 0, 0, time.UTC)
	clock := limit.NewFakeClock(t0)
	var mu sync.Mutex
	var goldAt []time.Duration
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "gold") {
			mu.Lock()
			goldAt = append(goldAt, clock.Now().Sub(t0))
			mu.Unlock()
		}
		_, _ = io.WriteString(w, "[]")
	}))
	defer srv.Close()
	client := &aodp.Client{BaseURLs: map[string]string{"europe": srv.URL}, Clock: clock}
	// Watched items (from other tests) may be fetched too: the fake answers [] for everything.
	d := Deps{Servers: []string{"europe"}, Client: client, Store: store.New(pool), Log: slog.New(slog.NewJSONHandler(io.Discard, nil))}
	if err := Loop(ctx, d, LoopConfig{Interval: 10 * time.Second, Passes: 3, Clock: clock}); err != nil {
		t.Fatal(err)
	}
	if len(goldAt) != 3 || goldAt[0] != 0 || goldAt[1] != 10*time.Second || goldAt[2] != 20*time.Second {
		t.Fatalf("gold requests at %v, want [0s 10s 20s]", goldAt)
	}
}
