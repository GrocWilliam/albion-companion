// Package pass runs collection passes: which items are due, one pass, and the loop of passes.
package pass

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"albion-companion/collector/internal/aodp"
	"albion-companion/collector/internal/store"
)

const goldCount = 24

type Deps struct {
	Servers []string
	Client  *aodp.Client
	Store   *store.Store
	Log     *slog.Logger
}

// HistoryScales are the history time scales fetched every pass, in order.
var HistoryScales = []int{1, 6, 24}

// Due tells whether an item of priority is collected in the pass whose 0-based counter is n: high every pass,
// normal every 3rd, low every 6th (pass 0 takes every item).
func Due(priority string, n int) bool {
	switch priority {
	case "high":
		return true
	case "normal":
		return n%3 == 0
	default:
		return n%6 == 0
	}
}

// Run collects every server (prices of every due watched batch, then history per scale, then gold), then records the
// pass. A skipped batch is counted and the pass goes on. A cancelled context returns without recording.
// n is the 0-based pass counter (see Due).
func Run(ctx context.Context, d Deps, n int, start time.Time) (store.Stats, error) {
	var st store.Stats
	before := d.Client.Requests()
	watched, err := d.Store.Watchlist(ctx)
	if err != nil {
		return st, err
	}
	locations, err := d.Store.Locations(ctx)
	if err != nil {
		return st, err
	}
	var ids []string
	for _, w := range watched {
		if Due(w.Priority, n) {
			ids = append(ids, w.ItemID)
		}
	}
	for _, server := range d.Servers {
		if len(ids) > 0 && len(locations) > 0 {
			if err := collectPrices(ctx, d, server, ids, locations, start, &st); err != nil {
				return st, err
			}
			if err := collectHistory(ctx, d, server, ids, locations, &st); err != nil {
				return st, err
			}
		}
		points, err := d.Client.Gold(ctx, server, goldCount)
		if errors.Is(err, aodp.ErrSkipped) {
			st.SkippedBatches++
			continue
		}
		if err != nil {
			return st, err
		}
		changed, err := d.Store.UpsertGold(ctx, server, points)
		if err != nil {
			return st, err
		}
		st.Gold += changed
	}
	st.Requests = d.Client.Requests() - before
	if err := d.Store.InsertRun(ctx, st); err != nil {
		return st, err
	}
	d.Log.Info("pass finished", "pass", n+1, "requests", st.Requests, "snapshots", st.Snapshots, "history", st.History, "gold", st.Gold, "skippedBatches", st.SkippedBatches,
		"seconds", time.Since(start).Seconds())
	return st, nil
}

func collectPrices(ctx context.Context, d Deps, server string, ids, locations []string, start time.Time, st *store.Stats) error {
	for _, batch := range aodp.Batches(d.Client.BaseURL(server), aodp.PricesPath, ids, aodp.PricesQuery(locations)) {
		prices, err := d.Client.Prices(ctx, server, batch, locations)
		if errors.Is(err, aodp.ErrSkipped) {
			st.SkippedBatches++
			continue
		}
		if err != nil {
			return err
		}
		keep := wanted(batch, locations)
		kept := prices[:0]
		for _, p := range prices {
			if keep(p.ItemID, p.Location) {
				kept = append(kept, p)
			}
		}
		written, err := d.Store.InsertSnapshots(ctx, server, start, kept)
		if err != nil {
			return err
		}
		st.Snapshots += written
	}
	return nil
}

func collectHistory(ctx context.Context, d Deps, server string, ids, locations []string, st *store.Stats) error {
	for _, scale := range HistoryScales {
		for _, batch := range aodp.Batches(d.Client.BaseURL(server), aodp.HistoryPath, ids, aodp.HistoryQuery(locations, scale)) {
			points, err := d.Client.History(ctx, server, batch, locations, scale)
			if errors.Is(err, aodp.ErrSkipped) {
				st.SkippedBatches++
				continue
			}
			if err != nil {
				return err
			}
			keep := wanted(batch, locations)
			kept := points[:0]
			for _, p := range points {
				if keep(p.ItemID, p.Location) {
					kept = append(kept, p)
				}
			}
			written, err := d.Store.UpsertHistory(ctx, server, kept)
			if err != nil {
				return err
			}
			st.History += written
		}
	}
	return nil
}

// wanted tells whether a returned row belongs to the batch's ids and a known location: AODP may answer rows that were
// not asked for, and the tables' foreign keys would reject unknown ids or cities.
func wanted(ids, locations []string) func(item, location string) bool {
	idSet := make(map[string]bool, len(ids))
	for _, id := range ids {
		idSet[id] = true
	}
	locSet := make(map[string]bool, len(locations))
	for _, l := range locations {
		locSet[l] = true
	}
	return func(item, location string) bool { return idSet[item] && locSet[location] }
}
