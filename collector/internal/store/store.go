// Package store holds the collector's SQL.
package store

import (
	"context"
	"encoding/json"
	"time"

	"albion-companion/collector/internal/aodp"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Stats is the record of one pass.
type Stats struct {
	Requests       int `json:"requests"`
	Snapshots      int `json:"snapshots"`
	History        int `json:"history"`
	Gold           int `json:"gold"`
	SkippedBatches int `json:"skippedBatches"`
}

type Store struct{ pool *pgxpool.Pool }

func New(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// UpsertGold writes the points and returns how many rows were inserted or changed.
func (s *Store) UpsertGold(ctx context.Context, server string, points []aodp.GoldPoint) (int, error) {
	if len(points) == 0 {
		return 0, nil
	}
	batch := &pgx.Batch{}
	for _, p := range points {
		batch.Queue(`INSERT INTO gold_prices (server, ts, price) VALUES ($1, $2, $3)
ON CONFLICT (server, ts) DO UPDATE SET price = excluded.price WHERE gold_prices.price IS DISTINCT FROM excluded.price`,
			server, p.TS, p.Price)
	}
	res := s.pool.SendBatch(ctx, batch)
	defer res.Close()
	changed := 0
	for range points {
		tag, err := res.Exec()
		if err != nil {
			return changed, err
		}
		changed += int(tag.RowsAffected())
	}
	return changed, nil
}

// InsertRun records a finished pass.
func (s *Store) InsertRun(ctx context.Context, st Stats) error {
	b, err := json.Marshal(st)
	if err != nil {
		return err
	}
	_, err = s.pool.Exec(ctx, `INSERT INTO data_runs (kind, finished_at, stats) VALUES ('collector', now(), $1::jsonb)`, string(b))
	return err
}

// WatchItem is one watched item with its highest priority over its locations.
type WatchItem struct {
	ItemID   string
	Priority string
}

// Watchlist returns one row per watched item (its highest priority), ordered by item id.
func (s *Store) Watchlist(ctx context.Context) ([]WatchItem, error) {
	rows, err := s.pool.Query(ctx, `SELECT item_id,
  (array_agg(priority ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END))[1]
FROM watchlist GROUP BY item_id ORDER BY item_id`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (WatchItem, error) {
		var w WatchItem
		err := r.Scan(&w.ItemID, &w.Priority)
		return w, err
	})
}

// Locations returns the location ids of the locations table, ordered.
func (s *Store) Locations(ctx context.Context) ([]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT location_id FROM locations ORDER BY location_id`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

type priceKey struct {
	item, location string
	quality        int
}

// InsertSnapshots stores the prices fetched at fetchedAt (the pass start), skipping every row whose four price dates
// equal those of the latest row of the same item, location, quality and server. It returns the rows inserted.
func (s *Store) InsertSnapshots(ctx context.Context, server string, fetchedAt time.Time, prices []aodp.Price) (int, error) {
	seen := map[priceKey]bool{}
	var (
		items, locs                []string
		quals                      []int16
		sMin, sMax, bMin, bMax     []*int64
		sMinD, sMaxD, bMinD, bMaxD []*time.Time
	)
	for _, p := range prices {
		k := priceKey{p.ItemID, p.Location, p.Quality}
		if seen[k] {
			continue
		}
		seen[k] = true
		items, locs, quals = append(items, p.ItemID), append(locs, p.Location), append(quals, int16(p.Quality))
		sMin, sMinD = append(sMin, p.SellPriceMin), append(sMinD, p.SellPriceMinDate)
		sMax, sMaxD = append(sMax, p.SellPriceMax), append(sMaxD, p.SellPriceMaxDate)
		bMin, bMinD = append(bMin, p.BuyPriceMin), append(bMinD, p.BuyPriceMinDate)
		bMax, bMaxD = append(bMax, p.BuyPriceMax), append(bMaxD, p.BuyPriceMaxDate)
	}
	if len(items) == 0 {
		return 0, nil
	}
	tag, err := s.pool.Exec(ctx, `INSERT INTO price_snapshots (item_id, location_id, quality, server,
  sell_price_min, sell_price_min_date, sell_price_max, sell_price_max_date,
  buy_price_min, buy_price_min_date, buy_price_max, buy_price_max_date, fetched_at)
SELECT u.item_id, u.location_id, u.quality, $1, u.smin, u.smind, u.smax, u.smaxd, u.bmin, u.bmind, u.bmax, u.bmaxd, $2
FROM unnest($3::text[], $4::text[], $5::int2[], $6::int8[], $7::timestamptz[], $8::int8[], $9::timestamptz[],
  $10::int8[], $11::timestamptz[], $12::int8[], $13::timestamptz[])
  AS u(item_id, location_id, quality, smin, smind, smax, smaxd, bmin, bmind, bmax, bmaxd)
WHERE NOT EXISTS (
  SELECT 1 FROM (
    SELECT l.sell_price_min_date, l.sell_price_max_date, l.buy_price_min_date, l.buy_price_max_date
    FROM price_snapshots l
    WHERE l.item_id = u.item_id AND l.location_id = u.location_id AND l.quality = u.quality AND l.server = $1
    ORDER BY l.fetched_at DESC LIMIT 1
  ) latest
  WHERE latest.sell_price_min_date IS NOT DISTINCT FROM u.smind
    AND latest.sell_price_max_date IS NOT DISTINCT FROM u.smaxd
    AND latest.buy_price_min_date IS NOT DISTINCT FROM u.bmind
    AND latest.buy_price_max_date IS NOT DISTINCT FROM u.bmaxd
)
ON CONFLICT DO NOTHING`,
		server, fetchedAt, items, locs, quals, sMin, sMinD, sMax, sMaxD, bMin, bMinD, bMax, bMaxD)
	if err != nil {
		return 0, err
	}
	return int(tag.RowsAffected()), nil
}

type historyKey struct {
	item, location string
	quality, scale int
	ts             time.Time
}

// UpsertHistory writes the points, updating a stored point only when its average price or count differ.
// It returns the rows inserted or changed.
func (s *Store) UpsertHistory(ctx context.Context, server string, points []aodp.HistoryPoint) (int, error) {
	seen := map[historyKey]bool{}
	var (
		items, locs   []string
		quals, scales []int16
		tss           []time.Time
		avgs, counts  []*int64
	)
	for _, p := range points {
		k := historyKey{p.ItemID, p.Location, p.Quality, p.Scale, p.TS.UTC()}
		if seen[k] {
			continue
		}
		seen[k] = true
		items, locs = append(items, p.ItemID), append(locs, p.Location)
		quals, scales, tss = append(quals, int16(p.Quality)), append(scales, int16(p.Scale)), append(tss, p.TS)
		avgs, counts = append(avgs, p.AvgPrice), append(counts, p.ItemCount)
	}
	if len(items) == 0 {
		return 0, nil
	}
	tag, err := s.pool.Exec(ctx, `INSERT INTO price_history (item_id, location_id, quality, server, ts, scale, avg_price, item_count)
SELECT u.item_id, u.location_id, u.quality, $1, u.ts, u.scale, u.avg_price, u.item_count
FROM unnest($2::text[], $3::text[], $4::int2[], $5::timestamptz[], $6::int2[], $7::int8[], $8::int8[])
  AS u(item_id, location_id, quality, ts, scale, avg_price, item_count)
ON CONFLICT (item_id, location_id, quality, server, ts, scale) DO UPDATE
  SET avg_price = excluded.avg_price, item_count = excluded.item_count
  WHERE (price_history.avg_price, price_history.item_count) IS DISTINCT FROM (excluded.avg_price, excluded.item_count)`,
		server, items, locs, quals, tss, scales, avgs, counts)
	if err != nil {
		return 0, err
	}
	return int(tag.RowsAffected()), nil
}

// Retain thins price_snapshots as of now: rows older than 12 months are deleted, and among rows older than 14 days
// only the last one of each item, location, quality, server and UTC hour is kept. It returns the rows deleted.
func (s *Store) Retain(ctx context.Context, now time.Time) (int, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	old, err := tx.Exec(ctx, `DELETE FROM price_snapshots WHERE fetched_at < $1::timestamptz - interval '12 months'`, now)
	if err != nil {
		return 0, err
	}
	thinned, err := tx.Exec(ctx, `DELETE FROM price_snapshots p
WHERE p.fetched_at < $1::timestamptz - interval '14 days'
  AND EXISTS (
    SELECT 1 FROM price_snapshots l
    WHERE l.item_id = p.item_id AND l.location_id = p.location_id AND l.quality = p.quality AND l.server = p.server
      AND date_trunc('hour', l.fetched_at, 'UTC') = date_trunc('hour', p.fetched_at, 'UTC')
      AND l.fetched_at > p.fetched_at
  )`, now)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return int(old.RowsAffected() + thinned.RowsAffected()), nil
}
