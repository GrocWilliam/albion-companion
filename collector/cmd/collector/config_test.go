package main

import (
	"strings"
	"testing"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestDefaults(t *testing.T) {
	c, err := parseConfig(env(nil))
	if err != nil {
		t.Fatal(err)
	}
	if c.MaxRPM != 120 || c.MaxPer5Min != 250 || c.PassSeconds != 300 || c.Passes != 0 || c.ClockScale != 1 ||
		len(c.Servers) != 1 || c.Servers[0] != "europe" {
		t.Fatalf("bad defaults: %+v", c)
	}
}

func TestOnce(t *testing.T) {
	c, err := parseConfig(env(map[string]string{"COLLECTOR_ONCE": "1", "COLLECTOR_PASSES": "5"}))
	if err != nil || c.Passes != 1 {
		t.Fatalf("got %+v %v", c, err)
	}
}

func TestErrors(t *testing.T) {
	for _, kv := range [][2]string{
		{"AODP_SERVERS", "mars"}, {"AODP_MAX_RPM", "abc"}, {"AODP_MAX_RPM", "0"}, {"COLLECTOR_CLOCK_SCALE", "0"},
	} {
		k, v := kv[0], kv[1]
		_, err := parseConfig(env(map[string]string{k: v}))
		if err == nil {
			t.Errorf("%s=%s: expected error", k, v)
		}
	}
	_, err := parseConfig(env(map[string]string{"AODP_SERVERS": "mars"}))
	if err == nil || !strings.Contains(err.Error(), "AODP_SERVERS") {
		t.Fatalf("error should name the variable: %v", err)
	}
}
