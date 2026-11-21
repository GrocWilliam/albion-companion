package aodp

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestBatchesStayUnderLimit(t *testing.T) {
	ids := make([]string, 300)
	for i := range ids {
		ids[i] = fmt.Sprintf("T4_SYNTH_ITEM_%06d", i)
	}
	base, query := "http://127.0.0.1:12345", PricesQuery([]string{"Black Market", "Fort Sterling", "Caerleon"})
	batches := Batches(base, PricesPath, ids, query)
	if len(batches) < 2 {
		t.Fatalf("want several batches, got %d", len(batches))
	}
	seen := 0
	for _, b := range batches {
		u := base + PricesPath + escapeList(b, false) + ".json?" + query
		if len(u) >= MaxURLLength {
			t.Fatalf("url of %d chars", len(u))
		}
		for _, id := range b {
			if id != ids[seen] {
				t.Fatalf("order broken at %d", seen)
			}
			seen++
		}
	}
	if seen != len(ids) {
		t.Fatalf("seen %d ids", seen)
	}
	// A batch is as full as allowed: one more id would cross the limit.
	first := batches[0]
	next := batches[1][0]
	if u := base + PricesPath + escapeList(append(append([]string{}, first...), next), false) + ".json?" + query; len(u) < MaxURLLength {
		t.Fatalf("first batch could hold one more id (%d chars)", len(u))
	}
}

func TestBatchesEdgeCases(t *testing.T) {
	if b := Batches("http://x", PricesPath, nil, "q"); len(b) != 0 {
		t.Fatalf("empty ids gave %v", b)
	}
	long := strings.Repeat("A", MaxURLLength)
	if b := Batches("http://x", PricesPath, []string{"T4_BAG", long, "T5_BAG"}, "q"); len(b) != 3 {
		t.Fatalf("long id batches %v", len(b))
	}
}

func serveFile(t *testing.T, file string, check func(*http.Request)) *httptest.Server {
	data, err := os.ReadFile("../../../tests/fixtures/aodp/" + file)
	if err != nil {
		t.Fatal(err)
	}
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		check(r)
		w.Write(data)
	}))
}

func TestPricesRequestAndParsing(t *testing.T) {
	srv := serveFile(t, "prices.json", func(r *http.Request) {
		want := "/api/v2/stats/prices/T4_BAG,T5_MAIN_SWORD@2.json?locations=Black%20Market,Caerleon&qualities=1,2,3,4,5"
		if r.URL.RequestURI() != want {
			t.Errorf("request %s", r.URL.RequestURI())
		}
	})
	defer srv.Close()
	c, _ := newClient(srv.URL)
	prices, err := c.Prices(context.Background(), "europe", []string{"T4_BAG", "T5_MAIN_SWORD@2"}, []string{"Black Market", "Caerleon"})
	if err != nil || len(prices) == 0 {
		t.Fatalf("prices=%d err=%v", len(prices), err)
	}
	p := prices[0]
	if p.ItemID != "T4_BAG" || p.Location != "Black Market" || p.Quality != 1 {
		t.Fatalf("first row %+v", p)
	}
	if p.SellPriceMin == nil || *p.SellPriceMin != 5010 || p.SellPriceMinDate == nil || p.SellPriceMinDate.Hour() != 10 {
		t.Fatalf("sell min %+v", p)
	}
	if p.BuyPriceMin != nil || p.BuyPriceMinDate != nil || p.BuyPriceMax != nil || p.BuyPriceMaxDate != nil {
		t.Fatalf("zero prices and 0001 dates must be nil: %+v", p)
	}
}

func TestParseDropsBadQualities(t *testing.T) {
	rows := []priceRow{{ItemID: "A", City: "X", Quality: 0}, {ItemID: "A", City: "X", Quality: 6}, {ItemID: "A", City: "X", Quality: 5}}
	if got := parsePrices(rows); len(got) != 1 || got[0].Quality != 5 {
		t.Fatalf("got %+v", got)
	}
	h := []historyRow{{ItemID: "A", Location: "X", Quality: 7}}
	h[0].Data = append(h[0].Data, struct {
		ItemCount int64  `json:"item_count"`
		AvgPrice  int64  `json:"avg_price"`
		Timestamp string `json:"timestamp"`
	}{1, 2, "2026-01-01T00:00:00"})
	if got := parseHistory(h, 1); len(got) != 0 {
		t.Fatalf("quality 7 kept: %+v", got)
	}
}

func TestHistoryRequestAndParsing(t *testing.T) {
	srv := serveFile(t, "history-6.json", func(r *http.Request) {
		if r.URL.RequestURI() != "/api/v2/stats/history/T4_BAG.json?locations=Caerleon&time-scale=6" {
			t.Errorf("request %s", r.URL.RequestURI())
		}
	})
	defer srv.Close()
	c, _ := newClient(srv.URL)
	pts, err := c.History(context.Background(), "europe", []string{"T4_BAG"}, []string{"Caerleon"}, 6)
	if err != nil || len(pts) == 0 {
		t.Fatalf("points=%d err=%v", len(pts), err)
	}
	p := pts[0]
	if p.Scale != 6 || p.ItemID != "T4_BAG" || p.AvgPrice == nil || *p.AvgPrice != 5000 || p.ItemCount == nil || *p.ItemCount != 10 {
		t.Fatalf("first point %+v", p)
	}
}

func TestUnreadablePricesSkipped(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("{")) }))
	defer srv.Close()
	c, _ := newClient(srv.URL)
	if _, err := c.Prices(context.Background(), "europe", []string{"T4_BAG"}, []string{"Caerleon"}); !errors.Is(err, ErrSkipped) {
		t.Fatalf("err=%v", err)
	}
}
