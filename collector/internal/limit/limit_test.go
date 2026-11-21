package limit

import (
	"context"
	"testing"
	"time"
)

var t0 = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

func TestBackoff(t *testing.T) {
	cases := map[int]time.Duration{1: 2 * time.Second, 2: 4 * time.Second, 3: 8 * time.Second, 9: 5 * time.Minute, 100: 5 * time.Minute}
	for n, want := range cases {
		if got := (Backoff{}).Delay(n); got != want {
			t.Errorf("Delay(%d) = %v, want %v", n, got, want)
		}
	}
}

func TestLimiterRPM(t *testing.T) {
	c := NewFakeClock(t0)
	l := New(c, []Window{{60 * time.Second, 3}, {300 * time.Second, 100}})
	for i := 0; i < 3; i++ {
		if err := l.Wait(context.Background()); err != nil {
			t.Fatal(err)
		}
	}
	if c.Now() != t0 {
		t.Fatalf("first three should not wait, now=%v", c.Now())
	}
	if err := l.Wait(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got := c.Now().Sub(t0); got != 60*time.Second {
		t.Fatalf("fourth waited %v, want 60s", got)
	}
}

func TestLimiterPer5Min(t *testing.T) {
	c := NewFakeClock(t0)
	l := New(c, []Window{{60 * time.Second, 2}, {300 * time.Second, 4}})
	for i := 0; i < 5; i++ {
		if err := l.Wait(context.Background()); err != nil {
			t.Fatal(err)
		}
	}
	// starts: 0,0,60,60, then the fifth must wait until 300.
	if got := c.Now().Sub(t0); got != 300*time.Second {
		t.Fatalf("fifth at %v, want 300s", got)
	}
}

func TestLimiterCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	l := New(NewFakeClock(t0), []Window{{time.Second, 1}})
	if err := l.Wait(ctx); err == nil {
		t.Fatal("expected context error")
	}
}

func TestScaledClockSleep(t *testing.T) {
	c := &ScaledClock{Factor: 1000}
	start := time.Now()
	if err := c.Sleep(context.Background(), 10*time.Second); err != nil {
		t.Fatal(err)
	}
	if time.Since(start) > 2*time.Second {
		t.Fatal("scaled sleep too long")
	}
}
