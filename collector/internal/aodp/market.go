package aodp

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
	"time"
)

// MaxURLLength bounds every full request URL (base + path + query); AODP rejects longer ones.
const MaxURLLength = 4000

// Path prefixes of the prices and history endpoints (ids and ".json" follow).
const (
	PricesPath  = "/api/v2/stats/prices/"
	HistoryPath = "/api/v2/stats/history/"
)

// Price is one current-price row of an item, location and quality. Nil = no data (AODP sends 0 or 0001-01-01).
type Price struct {
	ItemID           string
	Location         string
	Quality          int
	SellPriceMin     *int64
	SellPriceMinDate *time.Time
	SellPriceMax     *int64
	SellPriceMaxDate *time.Time
	BuyPriceMin      *int64
	BuyPriceMinDate  *time.Time
	BuyPriceMax      *int64
	BuyPriceMaxDate  *time.Time
}

// HistoryPoint is one averaged price of an item, location and quality at one time scale (hours: 1, 6 or 24).
type HistoryPoint struct {
	ItemID    string
	Location  string
	Quality   int
	Scale     int
	TS        time.Time
	AvgPrice  *int64
	ItemCount *int64
}

type priceRow struct {
	ItemID           string `json:"item_id"`
	City             string `json:"city"`
	Quality          int    `json:"quality"`
	SellPriceMin     int64  `json:"sell_price_min"`
	SellPriceMinDate string `json:"sell_price_min_date"`
	SellPriceMax     int64  `json:"sell_price_max"`
	SellPriceMaxDate string `json:"sell_price_max_date"`
	BuyPriceMin      int64  `json:"buy_price_min"`
	BuyPriceMinDate  string `json:"buy_price_min_date"`
	BuyPriceMax      int64  `json:"buy_price_max"`
	BuyPriceMaxDate  string `json:"buy_price_max_date"`
}

type historyRow struct {
	Location string `json:"location"`
	ItemID   string `json:"item_id"`
	Quality  int    `json:"quality"`
	Data     []struct {
		ItemCount int64  `json:"item_count"`
		AvgPrice  int64  `json:"avg_price"`
		Timestamp string `json:"timestamp"`
	} `json:"data"`
}

// escapeList escapes each value for a URL and joins them with literal commas.
func escapeList(values []string, query bool) string {
	parts := make([]string, len(values))
	for i, v := range values {
		if query {
			parts[i] = strings.ReplaceAll(url.QueryEscape(v), "+", "%20")
		} else {
			parts[i] = url.PathEscape(v)
		}
	}
	return strings.Join(parts, ",")
}

// PricesQuery is the query string of a prices request.
func PricesQuery(locations []string) string {
	return "locations=" + escapeList(locations, true) + "&qualities=1,2,3,4,5"
}

// HistoryQuery is the query string of a history request.
func HistoryQuery(locations []string, scale int) string {
	return fmt.Sprintf("locations=%s&time-scale=%d", escapeList(locations, true), scale)
}

// Batches groups ids, in order, so that every URL base + path + <ids comma-separated>.json?query stays under
// MaxURLLength characters. An id too long on its own still gets its own batch.
func Batches(base, path string, ids []string, query string) [][]string {
	fixed := len(base) + len(path) + len(".json?") + len(query)
	var out [][]string
	var cur []string
	length := fixed
	for _, id := range ids {
		n := len(url.PathEscape(id))
		add := n
		if len(cur) > 0 {
			add++ // comma
		}
		if len(cur) > 0 && length+add >= MaxURLLength {
			out = append(out, cur)
			cur, length, add = nil, fixed, n
		}
		cur = append(cur, id)
		length += add
	}
	if len(cur) > 0 {
		out = append(out, cur)
	}
	return out
}

// BaseURL is the API root of server ("" when unknown).
func (c *Client) BaseURL(server string) string { return c.BaseURLs[server] }

// Prices returns the current prices of ids in locations, qualities 1 to 5.
func (c *Client) Prices(ctx context.Context, server string, ids, locations []string) ([]Price, error) {
	body, err := c.get(ctx, server, PricesPath+escapeList(ids, false)+".json?"+PricesQuery(locations))
	if err != nil {
		return nil, err
	}
	var rows []priceRow
	if err := json.Unmarshal(body, &rows); err != nil {
		c.warn("unreadable prices response, batch skipped", "server", server, "error", err.Error())
		return nil, ErrSkipped
	}
	return parsePrices(rows), nil
}

// History returns the averaged prices of ids in locations at scale (1, 6 or 24 hours).
func (c *Client) History(ctx context.Context, server string, ids, locations []string, scale int) ([]HistoryPoint, error) {
	body, err := c.get(ctx, server, HistoryPath+escapeList(ids, false)+".json?"+HistoryQuery(locations, scale))
	if err != nil {
		return nil, err
	}
	var rows []historyRow
	if err := json.Unmarshal(body, &rows); err != nil {
		c.warn("unreadable history response, batch skipped", "server", server, "error", err.Error())
		return nil, ErrSkipped
	}
	return parseHistory(rows, scale), nil
}

func validQuality(q int) bool { return q >= 1 && q <= 5 }

// price is nil for 0 (AODP's "no data") and negative values.
func price(v int64) *int64 {
	if v <= 0 {
		return nil
	}
	return &v
}

// date is nil for AODP's 0001-01-01 placeholder and unreadable dates.
func date(s string) *time.Time {
	t, err := parseTime(s)
	if err != nil || t.Year() <= 1 {
		return nil
	}
	return &t
}

func parsePrices(rows []priceRow) []Price {
	out := make([]Price, 0, len(rows))
	for _, r := range rows {
		if !validQuality(r.Quality) || r.ItemID == "" || r.City == "" {
			continue
		}
		out = append(out, Price{
			ItemID: r.ItemID, Location: r.City, Quality: r.Quality,
			SellPriceMin: price(r.SellPriceMin), SellPriceMinDate: date(r.SellPriceMinDate),
			SellPriceMax: price(r.SellPriceMax), SellPriceMaxDate: date(r.SellPriceMaxDate),
			BuyPriceMin: price(r.BuyPriceMin), BuyPriceMinDate: date(r.BuyPriceMinDate),
			BuyPriceMax: price(r.BuyPriceMax), BuyPriceMaxDate: date(r.BuyPriceMaxDate),
		})
	}
	return out
}

func parseHistory(rows []historyRow, scale int) []HistoryPoint {
	var out []HistoryPoint
	for _, r := range rows {
		if !validQuality(r.Quality) || r.ItemID == "" || r.Location == "" {
			continue
		}
		for _, d := range r.Data {
			ts := date(d.Timestamp)
			if ts == nil {
				continue // the timestamp is part of the key
			}
			count := d.ItemCount
			var countPtr *int64
			if count >= 0 {
				countPtr = &count
			}
			out = append(out, HistoryPoint{
				ItemID: r.ItemID, Location: r.Location, Quality: r.Quality, Scale: scale,
				TS: *ts, AvgPrice: price(d.AvgPrice), ItemCount: countPtr,
			})
		}
	}
	return out
}
