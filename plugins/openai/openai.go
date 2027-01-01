// Package openai identifies published request origins, independently of hosting.
package openai

import (
	"encoding/json"
	"fmt"
	"net/netip"

	"github.com/zhengkai/ipset/internal/provider"
)

var agents = map[string]string{"gptbot.json": "GPTBot", "searchbot.json": "OAI-SearchBot", "chatgpt-user.json": "ChatGPT-User", "adsbot.json": "OAI-AdsBot"}

func sources() map[string]string {
	files := map[string]string{}
	for name := range agents {
		files[name] = "https://openai.com/" + name
	}
	return files
}

var Plugin = provider.Plugin{
	Name:        "openai",
	Sources:     sources(),
	ServiceOnly: true,
	Parse:       parse,
	Match: func(rows []provider.Entry) (string, any) {
		_, services := provider.Labels(rows)
		return "openai", map[string]any{"services": services}
	},
}

func parse(files map[string][]byte) ([]provider.Entry, error) {
	var rows []provider.Entry
	for file, agent := range agents {
		var data struct {
			Prefixes []struct{ IPv4Prefix, IPv6Prefix netip.Prefix }
		}
		if err := json.Unmarshal(files[file], &data); err != nil {
			return nil, fmt.Errorf("%s: %w", file, err)
		}
		if len(data.Prefixes) == 0 {
			return nil, fmt.Errorf("empty %s", file)
		}
		for _, entry := range data.Prefixes {
			a, b := entry.IPv4Prefix, entry.IPv6Prefix
			if a.IsValid() == b.IsValid() || a.Addr().Is6() || b.Addr().Is4() {
				return nil, fmt.Errorf("invalid prefix in %s", file)
			}
			if b.IsValid() {
				a = b
			}
			rows = append(rows, provider.Entry{Prefix: a, Service: agent})
		}
	}
	return rows, nil
}
