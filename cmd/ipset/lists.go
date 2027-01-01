package main

import (
	"archive/zip"
	"bytes"
	"fmt"
	"maps"
	"net/netip"
	"os"
	"path/filepath"
	"slices"
)

type listStats struct {
	IPv4 int `json:"ipv4"`
	IPv6 int `json:"ipv6"`
}

type providerLists map[string][]span

// The index sweep already resolved overlaps and holes. Ignore changes of
// service, region or ASN within a continuous range of the same provider.
func (lists providerLists) add(name string, first, last netip.Addr) {
	ranges := lists[name]
	if n := len(ranges); n > 0 && ranges[n-1].last.Next() == first {
		ranges[n-1].last = last
		return
	}
	lists[name] = append(ranges, span{first: first, last: last})
}

func (lists providerLists) write(dir string) (map[string]listStats, error) {
	if len(lists) == 0 {
		return nil, nil
	}
	path := filepath.Join(dir, "providers")
	if err := os.MkdirAll(path, 0755); err != nil {
		return nil, err
	}
	stats := make(map[string]listStats)
	var archive bytes.Buffer
	bundle := zip.NewWriter(&archive)
	// Fixed order and no file timestamps keep identical snapshots byte-identical.
	for _, name := range slices.Sorted(maps.Keys(lists)) {
		var text bytes.Buffer
		var count listStats
		for _, r := range lists[name] {
			r.prefixes(func(p netip.Prefix) {
				fmt.Fprintln(&text, p)
				if p.Addr().Is4() {
					count.IPv4++
				} else {
					count.IPv6++
				}
			})
		}
		stats[name] = count
		filename := name + ".txt"
		if err := os.WriteFile(filepath.Join(path, filename), text.Bytes(), 0644); err != nil {
			return nil, err
		}
		file, err := bundle.Create(filename)
		if err != nil {
			return nil, err
		}
		if _, err := file.Write(text.Bytes()); err != nil {
			return nil, err
		}
	}
	if err := bundle.Close(); err != nil {
		return nil, err
	}
	return stats, os.WriteFile(filepath.Join(path, "ipset-providers.zip"), archive.Bytes(), 0644)
}
