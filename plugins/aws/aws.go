package aws

import (
	"encoding/json"
	"fmt"
	"net/netip"

	"github.com/zhengkai/ipset/internal/provider"
)

var Plugin = provider.Plugin{
	Name:    "aws",
	Sources: map[string]string{"ip-ranges.json": "https://ip-ranges.amazonaws.com/ip-ranges.json"},
	Parse:   parse,
	Match:   details,
}

func parse(files map[string][]byte) ([]provider.Entry, error) {
	type record struct {
		V4      netip.Prefix `json:"ip_prefix"`
		V6      netip.Prefix `json:"ipv6_prefix"`
		Region  string       `json:"region"`
		Service string       `json:"service"`
	}
	var data struct {
		V4 []record `json:"prefixes"`
		V6 []record `json:"ipv6_prefixes"`
	}
	if err := json.Unmarshal(files["ip-ranges.json"], &data); err != nil {
		return nil, err
	}
	if len(data.V4) == 0 || len(data.V6) == 0 {
		return nil, fmt.Errorf("missing IPv4 or IPv6 list")
	}
	var out []provider.Entry
	for family, list := range [][]record{data.V4, data.V6} {
		for _, r := range list {
			p := r.V4
			if family == 1 {
				p = r.V6
			}
			if !p.IsValid() || p.Addr().Is4() != (family == 0) || r.Service == "" || r.Region == "" {
				return nil, fmt.Errorf("invalid AWS entry: %+v", r)
			}
			out = append(out, provider.Entry{Prefix: p, Service: r.Service, Region: r.Region})
		}
	}
	return out, nil
}

func details(matches []provider.Entry) (string, any) {
	regions, services := provider.Labels(matches)
	result := map[string]any{"services": services}
	provider.SetRegions(result, regions)
	return "aws", result
}
