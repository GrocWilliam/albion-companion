package aodp

import (
	"compress/gzip"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"sync/atomic"
	"testing"
	"time"

	"albion-companion/collector/internal/limit"
)

func newClient(url string) (*Client, *limit.FakeClock) {
	clock := limit.NewFakeClock(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC))
	return &Client{
		BaseURLs: map[string]string{"europe": url},
		Limiter:  limit.New(clock, []limit.Window{{Span: time.Minute, Count: 1000}}),
		Clock:    clock,
	}, clock
}

func TestGoldGzipFixture(t *testing.T) {
	data, err := os.ReadFile("../../../tests/fixtures/aodp/gold.json")
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.RequestURI() != "/api/v2/stats/gold.json?count=24" || r.Header.Get("Accept-Encoding") != "gzip" {
			t.Errorf("unexpected request %s %v", r.URL, r.Header)
		}
		w.Header().Set("Content-Encoding", "gzip")
		zw := gzip.NewWriter(w)
		zw.Write(data)
		zw.Close()
	}))
	defer srv.Close()
	c, _ := newClient(srv.URL)
	pts, err := c.Gold(context.Background(), "europe", 24)
	if err != nil || len(pts) < 24 {
		t.Fatalf("points=%d err=%v", len(pts), err)
	}
}

func TestRetryThenSuccess(t *testing.T) {
	var n atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if n.Add(1) <= 2 {
			w.WriteHeader(429)
			return
		}
		w.Write([]byte(`[{"price":5,"timestamp":"2026-01-01T00:00:00"}]`))
	}))
	defer srv.Close()
	c, clock := newClient(srv.URL)
	start := clock.Now()
	pts, err := c.Gold(context.Background(), "europe", 24)
	if err != nil || len(pts) != 1 || c.Requests() != 3 {
		t.Fatalf("pts=%v err=%v requests=%d", pts, err, c.Requests())
	}
	if got := clock.Now().Sub(start); got != 6*time.Second {
		t.Fatalf("waited %v, want 6s", got)
	}
}

func TestSkippedAfterFiveFailures(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(503) }))
	defer srv.Close()
	c, _ := newClient(srv.URL)
	if _, err := c.Gold(context.Background(), "europe", 24); !errors.Is(err, ErrSkipped) || c.Requests() != 5 {
		t.Fatalf("err=%v requests=%d", err, c.Requests())
	}
}

func TestClientErrorSkipsAtOnce(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(400) }))
	defer srv.Close()
	c, _ := newClient(srv.URL)
	if _, err := c.Gold(context.Background(), "europe", 24); !errors.Is(err, ErrSkipped) || c.Requests() != 1 {
		t.Fatalf("err=%v requests=%d", err, c.Requests())
	}
}

func TestNetworkErrorRetries(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	url := srv.URL
	srv.Close()
	c, _ := newClient(url)
	if _, err := c.Gold(context.Background(), "europe", 24); !errors.Is(err, ErrSkipped) || c.Requests() != 5 {
		t.Fatalf("err=%v requests=%d", err, c.Requests())
	}
}
