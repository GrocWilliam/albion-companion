package pass

import "testing"

func TestWantedKeepsBatchIdsAndKnownLocations(t *testing.T) {
	keep := wanted([]string{"T4_BAG"}, []string{"Caerleon", "Black Market"})
	cases := []struct {
		item, loc string
		want      bool
	}{
		{"T4_BAG", "Caerleon", true},
		{"T4_BAG", "Black Market", true},
		{"T4_PLANKS", "Caerleon", false},
		{"T4_BAG", "Atlantis", false},
	}
	for _, c := range cases {
		if got := keep(c.item, c.loc); got != c.want {
			t.Errorf("wanted(%s, %s) = %v", c.item, c.loc, got)
		}
	}
}
