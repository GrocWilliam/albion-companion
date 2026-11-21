package pass

import (
	"context"
	"fmt"
	"time"

	"albion-companion/collector/internal/limit"
)

// LoopConfig paces the passes.
type LoopConfig struct {
	Interval time.Duration // from pass start to pass start, on Clock
	Passes   int           // 0 = forever
	Clock    limit.Clock
}

// RetentionHour is the UTC hour from which the daily retention may run.
const RetentionHour = 3

// retention remembers the UTC date retention last ran on (in memory: a restart may rerun it, which is harmless).
type retention struct{ done string }

// due tells whether retention runs in a pass starting at start: at or after 03:00 UTC on a date not yet done.
func (r *retention) due(start time.Time) bool {
	u := start.UTC()
	return u.Hour() >= RetentionHour && u.Format("2006-01-02") != r.done
}

// Loop runs passes until cfg.Passes is reached or ctx is cancelled; a cancelled context returns nil. A pass starts
// every cfg.Interval; one that takes longer is followed right away by the next. Retention runs at the start of the
// first pass of each UTC date that starts at or after 03:00 UTC.
func Loop(ctx context.Context, d Deps, cfg LoopConfig) error {
	var ret retention
	for n := 0; cfg.Passes == 0 || n < cfg.Passes; n++ {
		start := cfg.Clock.Now()
		if ret.due(start) {
			deleted, err := d.Store.Retain(ctx, start)
			switch {
			case ctx.Err() != nil:
				return nil
			case err != nil:
				d.Log.Warn("retention failed", "error", err.Error())
			default:
				ret.done = start.UTC().Format("2006-01-02")
				d.Log.Info("retention finished", "deleted", deleted)
			}
		}
		if _, err := Run(ctx, d, n, start); err != nil {
			if ctx.Err() != nil {
				return nil
			}
			return fmt.Errorf("pass %d: %w", n+1, err)
		}
		if cfg.Passes != 0 && n+1 >= cfg.Passes {
			return nil
		}
		if wait := cfg.Interval - cfg.Clock.Now().Sub(start); wait > 0 {
			if err := cfg.Clock.Sleep(ctx, wait); err != nil {
				return nil
			}
		}
		if ctx.Err() != nil {
			return nil
		}
	}
	return nil
}
