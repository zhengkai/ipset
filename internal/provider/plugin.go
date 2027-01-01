// Package provider compiles public provider ranges into a common lookup table.
package provider

import (
	"fmt"
	"net/netip"
	"os"
	"path/filepath"
	"slices"
)

// Each plugin parses one complete snapshot and describes ALL of its matching
// prefixes at a given address, including less specific service labels.
type Plugin struct {
	Name    string
	Sources map[string]string
	Parse   func(map[string][]byte) ([]Entry, error)
	Details func([]Entry) any
}

type Entry struct {
	Prefix  netip.Prefix
	Service string
	Region  string
}

func (p Plugin) Read(dir string) ([]Entry, error) {
	files := make(map[string][]byte)
	for name := range p.Sources {
		b, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			return nil, err
		}
		files[name] = b
	}
	rows, err := p.Parse(files)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", p.Name, err)
	}
	if len(rows) == 0 {
		return nil, fmt.Errorf("%s: no provider prefixes", p.Name)
	}
	for _, r := range rows {
		if !r.Prefix.IsValid() || r.Prefix.Masked() != r.Prefix || r.Prefix.Addr().Is4In6() || r.Prefix.Bits() == 0 {
			return nil, fmt.Errorf("%s: invalid provider prefix %s", p.Name, r.Prefix)
		}
		for _, ch := range r.Region + r.Service {
			if ch < 32 || ch > 126 {
				return nil, fmt.Errorf("%s: non-ASCII label for %s", p.Name, r.Prefix)
			}
		}
	}
	return rows, nil
}

func Labels(rows []Entry) (regions, services []string) {
	for _, r := range rows {
		if r.Region != "" {
			regions = append(regions, r.Region)
		}
		if r.Service != "" {
			services = append(services, r.Service)
		}
	}
	slices.Sort(regions)
	slices.Sort(services)
	return slices.Compact(regions), slices.Compact(services)
}

// Same-provider prefixes can overlap across regions. Do not pick a region
// based on input order.
func SetRegions(details map[string]any, regions []string) {
	if len(regions) == 1 {
		details["region"] = regions[0]
	} else if len(regions) > 1 {
		details["regions"] = regions
	}
}
