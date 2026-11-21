package limit

import (
	"context"
	"sync"
	"time"
)

// Window allows at most Count request starts in any Span.
type Window struct {
	Span  time.Duration
	Count int
}

// Limiter blocks until a request may start without any window exceeding its count.
type Limiter struct {
	clock   Clock
	mu      sync.Mutex
	windows []Window
	rings   [][]time.Time // start times per window, oldest first, at most Count each
}

func New(clock Clock, windows []Window) *Limiter {
	return &Limiter{clock: clock, windows: windows, rings: make([][]time.Time, len(windows))}
}

// Wait returns once a request may start (and records it), or with the context error.
func (l *Limiter) Wait(ctx context.Context) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		now := l.clock.Now()
		var wait time.Duration
		for i, w := range l.windows {
			ring := l.rings[i]
			for len(ring) > 0 && !ring[0].Add(w.Span).After(now) {
				ring = ring[1:]
			}
			l.rings[i] = ring
			if len(ring) >= w.Count {
				if d := ring[0].Add(w.Span).Sub(now); d > wait {
					wait = d
				}
			}
		}
		if wait <= 0 {
			for i := range l.windows {
				l.rings[i] = append(l.rings[i], now)
			}
			return nil
		}
		if err := l.clock.Sleep(ctx, wait); err != nil {
			return err
		}
	}
}

// Backoff computes retry delays.
type Backoff struct{}

const maxBackoff = 5 * time.Minute

// Delay is 2 s * 2^(n-1), capped at 5 minutes.
func (Backoff) Delay(n int) time.Duration {
	if n < 1 {
		n = 1
	}
	if n > 20 {
		return maxBackoff
	}
	d := 2 * time.Second << (n - 1)
	if d > maxBackoff {
		return maxBackoff
	}
	return d
}
