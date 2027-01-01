package google

import (
	"encoding/json"
	"fmt"
	"net/netip"

	"github.com/zhengkai/ipset/internal/provider"
)

var Plugin = provider.Plugin{
	Name: "google",
	Sources: map[string]string{
		"goog.json":  "https://www.gstatic.com/ipranges/goog.json",
		"cloud.json": "https://www.gstatic.com/ipranges/cloud.json",
	},
	Parse: parse,
	Match: details,
}

func parse(files map[string][]byte) ([]provider.Entry, error) {
	var out []provider.Entry
	for _, name := range []string{"goog.json", "cloud.json"} {
		var data struct {
			Prefixes []struct {
				V4    netip.Prefix `json:"ipv4Prefix"`
				V6    netip.Prefix `json:"ipv6Prefix"`
				Scope string       `json:"scope"`
			} `json:"prefixes"`
		}
		if err := json.Unmarshal(files[name], &data); err != nil {
			return nil, fmt.Errorf("%s: %w", name, err)
		}
		if len(data.Prefixes) == 0 {
			return nil, fmt.Errorf("empty %s", name)
		}
		for _, r := range data.Prefixes {
			if r.V4.IsValid() == r.V6.IsValid() || r.V4.Addr().Is6() || r.V6.Addr().Is4() {
				return nil, fmt.Errorf("invalid %s entry: %+v", name, r)
			}
			p := r.V4
			if r.V6.IsValid() {
				p = r.V6
			}
			row := provider.Entry{Prefix: p}
			if name == "cloud.json" {
				if r.Scope == "" {
					return nil, fmt.Errorf("missing scope for %s", p)
				}
				row.Region = r.Scope
			}
			out = append(out, row)
		}
	}
	return out, nil
}

func details(matches []provider.Entry) (string, any) {
	regions, _ := provider.Labels(matches)
	result := map[string]any{"cloud": len(regions) > 0}
	provider.SetRegions(result, regions)
	return "google", result
}
