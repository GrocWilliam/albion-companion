// Package aodp is the client of the Albion Online Data Project API.
package aodp

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"sync/atomic"
	"time"

	"albion-companion/collector/internal/limit"
)

// ErrSkipped means the batch gives up for this pass (retries exhausted or a client error).
var ErrSkipped = errors.New("aodp: batch skipped")

const maxAttempts = 5

// GoldPoint is one gold price.
type GoldPoint struct {
	TS    time.Time
	Price int
}

type Client struct {
	BaseURLs map[string]string
	HTTP     *http.Client
	Limiter  *limit.Limiter
	Clock    limit.Clock
	Log      *slog.Logger

	requests atomic.Int64
}

// Requests is the number of HTTP attempts made so far.
func (c *Client) Requests() int { return int(c.requests.Load()) }

// get fetches path with retries; it returns the decoded body.
func (c *Client) get(ctx context.Context, server, path string) ([]byte, error) {
	base, ok := c.BaseURLs[server]
	if !ok {
		return nil, fmt.Errorf("aodp: unknown server %q", server)
	}
	httpc := c.HTTP
	if httpc == nil {
		httpc = &http.Client{Timeout: 30 * time.Second}
	}
	for attempt := 1; ; attempt++ {
		if c.Limiter != nil {
			if err := c.Limiter.Wait(ctx); err != nil {
				return nil, err
			}
		}
		body, status, err := c.attempt(ctx, httpc, base+path)
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if err == nil && status == http.StatusOK {
			return body, nil
		}
		if err == nil && status >= 400 && status < 500 && status != http.StatusTooManyRequests {
			c.warn("client error, batch skipped", "server", server, "path", path, "status", status)
			return nil, ErrSkipped
		}
		if attempt >= maxAttempts {
			c.warn("retries exhausted, batch skipped", "server", server, "path", path, "attempts", attempt, "status", status, "error", errString(err))
			return nil, ErrSkipped
		}
		delay := limit.Backoff{}.Delay(attempt)
		c.warn("request failed, retrying", "server", server, "path", path, "attempt", attempt, "status", status, "error", errString(err), "retryIn", delay.String())
		if err := c.Clock.Sleep(ctx, delay); err != nil {
			return nil, err
		}
	}
}

func (c *Client) attempt(ctx context.Context, httpc *http.Client, url string) ([]byte, int, error) {
	c.requests.Add(1)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Accept-Encoding", "gzip")
	resp, err := httpc.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<20))
		return nil, resp.StatusCode, nil
	}
	var r io.Reader = resp.Body
	if resp.Header.Get("Content-Encoding") == "gzip" {
		zr, err := gzip.NewReader(resp.Body)
		if err != nil {
			return nil, resp.StatusCode, err
		}
		defer zr.Close()
		r = zr
	}
	b, err := io.ReadAll(r)
	return b, resp.StatusCode, err
}

func (c *Client) warn(msg string, args ...any) {
	if c.Log != nil {
		c.Log.Warn(msg, args...)
	}
}

func errString(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

type goldRow struct {
	Price     int    `json:"price"`
	Timestamp string `json:"timestamp"`
}

// parseTime reads an AODP timestamp; without a zone it is UTC.
func parseTime(s string) (time.Time, error) {
	for _, layout := range []string{"2006-01-02T15:04:05", time.RFC3339Nano} {
		if t, err := time.ParseInLocation(layout, s, time.UTC); err == nil {
			return t.UTC(), nil
		}
	}
	return time.Time{}, fmt.Errorf("bad timestamp %q", s)
}

// Gold returns the last count gold prices of server.
func (c *Client) Gold(ctx context.Context, server string, count int) ([]GoldPoint, error) {
	body, err := c.get(ctx, server, fmt.Sprintf("/api/v2/stats/gold.json?count=%d", count))
	if err != nil {
		return nil, err
	}
	var rows []goldRow
	if err := json.Unmarshal(body, &rows); err != nil {
		c.warn("unreadable gold response, batch skipped", "server", server, "error", err.Error())
		return nil, ErrSkipped
	}
	points := make([]GoldPoint, 0, len(rows))
	for _, r := range rows {
		ts, err := parseTime(r.Timestamp)
		if err != nil || r.Price < 0 {
			continue
		}
		points = append(points, GoldPoint{TS: ts, Price: r.Price})
	}
	return points, nil
}
