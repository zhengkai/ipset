// Package microsoft uses Microsoft's weekly Azure public cloud Service Tags.
package microsoft

import (
	"encoding/json"
	"fmt"
	"net/netip"
	"regexp"
	"strings"

	"github.com/zhengkai/ipset/internal/provider"
)

var Plugin = provider.Plugin{
	Name:    "microsoft",
	Sources: map[string]string{"ServiceTags_Public.json": "https://www.microsoft.com/en-us/download/details.aspx?id=56519"},
	Resolve: resolve,
	Parse:   parse,
	Match:   details,
}

var link = regexp.MustCompile(`https://download\.microsoft\.com/download/[a-zA-Z0-9/-]+/ServiceTags_Public_[0-9]{8}\.json`)

func resolve(page []byte) (string, error) {
	file := link.Find(page)
	if file == nil {
		return "", fmt.Errorf("missing Azure Public download link")
	}
	return string(file), nil
}

func parse(files map[string][]byte) ([]provider.Entry, error) {
	var tags struct {
		Cloud  string
		Values []struct {
			Name       string
			Properties struct {
				Platform, Region string
				AddressPrefixes  []netip.Prefix
			}
		}
	}
	if err := json.Unmarshal(files["ServiceTags_Public.json"], &tags); err != nil {
		return nil, err
	}
	if tags.Cloud != "Public" {
		return nil, fmt.Errorf("invalid Azure cloud %q", tags.Cloud)
	}
	var rows []provider.Entry
	var found bool
	for _, tag := range tags.Values {
		p := tag.Properties
		if tag.Name == "" || p.Platform != "Azure" || len(p.AddressPrefixes) == 0 {
			return nil, fmt.Errorf("invalid Azure tag %q", tag.Name)
		}
		if tag.Name == "AzureCloud" {
			found = true
		}
		// Regional tags repeat their global name. Preserve non-regional suffixes
		// such as AzureFrontDoor.Backend.
		name := tag.Name
		if p.Region != "" {
			name, _, _ = strings.Cut(name, ".")
		}
		for _, prefix := range p.AddressPrefixes {
			rows = append(rows, provider.Entry{Prefix: prefix, Service: name, Region: p.Region})
		}
	}
	if !found {
		return nil, fmt.Errorf("missing AzureCloud tag")
	}
	return rows, nil
}

func details(matches []provider.Entry) (string, any) {
	regions, services := provider.Labels(matches)
	d := map[string]any{"services": services}
	provider.SetRegions(d, regions)
	return "microsoft", d
}
