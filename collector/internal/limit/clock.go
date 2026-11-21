// Package limit holds the clock abstraction, the shared request limiter and the retry backoff.
package limit

import (
	"context"
	"sync"
	"time"
)

// Clock is the time source of the collector; tests use FakeClock.
type Clock interface {
	Now() time.Time
	Sleep(ctx context.Context, d time.Duration) error
}

// RealClock is the wall clock.
type RealClock struct{}

func (RealClock) Now() time.Time { return time.Now() }

func (RealClock) Sleep(ctx context.Context, d time.Duration) error {
	if d <= 0 {
		return ctx.Err()
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}

// ScaledClock runs Factor times faster than real time (Factor 60: one simulated minute lasts one real second).
type ScaledClock struct {
	Factor float64
	once   sync.Once
	start  time.Time
}

func (c *ScaledClock) init() { c.once.Do(func() { c.start = time.Now() }) }

func (c *ScaledClock) Now() time.Time {
	c.init()
	return c.start.Add(time.Duration(float64(time.Since(c.start)) * c.Factor))
}

func (c *ScaledClock) Sleep(ctx context.Context, d time.Duration) error {
	return RealClock{}.Sleep(ctx, time.Duration(float64(d)/c.Factor))
}

// FakeClock never waits: Sleep advances its time instantly.
type FakeClock struct {
	mu  sync.Mutex
	now time.Time
}

func NewFakeClock(start time.Time) *FakeClock { return &FakeClock{now: start} }

func (c *FakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *FakeClock) Sleep(ctx context.Context, d time.Duration) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	c.mu.Lock()
	if d > 0 {
		c.now = c.now.Add(d)
	}
	c.mu.Unlock()
	return nil
}
