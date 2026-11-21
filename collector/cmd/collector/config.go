package main

import (
	"fmt"
	"strconv"
	"strings"
)

type Config struct {
	DatabaseURL string
	Servers     []string
	BaseURLs    map[string]string
	MaxRPM      int
	MaxPer5Min  int
	PassSeconds int
	Passes      int // 0 = forever
	ClockScale  float64
}

var defaultBaseURLs = map[string]string{
	"europe": "https://europe.albion-online-data.com",
	"west":   "https://west.albion-online-data.com",
	"east":   "https://east.albion-online-data.com",
}

// parseConfig reads the collector settings from getenv; the error names the offending variable.
func parseConfig(getenv func(string) string) (Config, error) {
	get := func(k, def string) string {
		if v := strings.TrimSpace(getenv(k)); v != "" {
			return v
		}
		return def
	}
	cfg := Config{
		DatabaseURL: get("DATABASE_URL", "postgres://albion:albion@localhost:5432/albion"),
		BaseURLs:    map[string]string{},
	}
	for _, s := range strings.Split(get("AODP_SERVERS", "europe"), ",") {
		s = strings.TrimSpace(s)
		if _, ok := defaultBaseURLs[s]; !ok {
			return cfg, fmt.Errorf("AODP_SERVERS: unknown server %q (expected europe, west or east)", s)
		}
		cfg.Servers = append(cfg.Servers, s)
	}
	for name, def := range defaultBaseURLs {
		cfg.BaseURLs[name] = strings.TrimRight(get("AODP_BASE_URL_"+strings.ToUpper(name), def), "/")
	}
	var err error
	if cfg.MaxRPM, err = positiveInt(get("AODP_MAX_RPM", "120"), "AODP_MAX_RPM"); err != nil {
		return cfg, err
	}
	if cfg.MaxPer5Min, err = positiveInt(get("AODP_MAX_PER_5MIN", "250"), "AODP_MAX_PER_5MIN"); err != nil {
		return cfg, err
	}
	if cfg.PassSeconds, err = positiveInt(get("COLLECTOR_PASS_SECONDS", "300"), "COLLECTOR_PASS_SECONDS"); err != nil {
		return cfg, err
	}
	passes, err := strconv.Atoi(get("COLLECTOR_PASSES", "0"))
	if err != nil || passes < 0 {
		return cfg, fmt.Errorf("COLLECTOR_PASSES: must be an integer >= 0")
	}
	cfg.Passes = passes
	if get("COLLECTOR_ONCE", "") == "1" {
		cfg.Passes = 1
	}
	scale, err := strconv.ParseFloat(get("COLLECTOR_CLOCK_SCALE", "1"), 64)
	if err != nil || !(scale > 0) || scale > 1e9 {
		return cfg, fmt.Errorf("COLLECTOR_CLOCK_SCALE: must be a number > 0")
	}
	cfg.ClockScale = scale
	return cfg, nil
}

func positiveInt(s, name string) (int, error) {
	n, err := strconv.Atoi(s)
	if err != nil || n < 1 {
		return 0, fmt.Errorf("%s: must be an integer >= 1", name)
	}
	return n, nil
}
