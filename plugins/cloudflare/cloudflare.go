package cloudflare

import (
	"fmt"
	"net/netip"
	"strings"

	"github.com/zhengkai/ipset/internal/provider"
)

var Plugin = provider.Plugin{
	Name: "cloudflare",
	Sources: map[string]string{
		"ips-v4": "https://www.cloudflare.com/ips-v4",
		"ips-v6": "https://www.cloudflare.com/ips-v6",
	},
	Parse: parse,
	Match: details,
}

func parse(files map[string][]byte) ([]provider.Entry, error) {
	var out []provider.Entry
	for _, name := range []string{"ips-v4", "ips-v6"} {
		fields := strings.Fields(string(files[name]))
		if len(fields) == 0 {
			return nil, fmt.Errorf("empty %s", name)
		}
		for _, cidr := range fields {
			p, err := netip.ParsePrefix(cidr)
			if err != nil || p.Addr().Is4() != (name == "ips-v4") {
				return nil, fmt.Errorf("invalid %s prefix %q", name, cidr)
			}
			out = append(out, provider.Entry{Prefix: p})
		}
	}
	return out, nil
}

func details(matches []provider.Entry) (string, any) {
	best := matches[0].Prefix
	for _, r := range matches[1:] {
		if r.Prefix.Bits() > best.Bits() {
			best = r.Prefix
		}
	}
	return "cloudflare", map[string]string{"cidr": best.String()}
}
