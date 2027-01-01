package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/netip"
	"path/filepath"
	"slices"

	"github.com/zhengkai/ipset/internal/provider"
)

type providerStats struct {
	Entries map[string]int       `json:"entries"`
	Lists   map[string]listStats `json:"lists,omitempty"`
	Bytes   int                  `json:"bytes"`
	IPv4    int                  `json:"ipv4Boundaries"`
	IPv6    int                  `json:"ipv6Boundaries"`
}

type providerRange struct {
	plugin *provider.Plugin
	entry  provider.Entry
}

type boundary struct {
	ip    netip.Addr
	owner *providerRange
	start bool
}

// A published application egress list can coexist with a network provider.
// Two independent network claims still stop publication.
func providerRecord(ip netip.Addr, active map[*providerRange]bool, inChina bool) (map[string]any, error) {
	groups := map[*provider.Plugin][]provider.Entry{}
	for r := range active {
		groups[r.plugin] = append(groups[r.plugin], r.entry)
	}
	result := map[string]any{}
	var network, service string
	for plugin, rows := range groups {
		name, details := plugin.Match(rows)
		if name == "" {
			continue
		}
		if isp, ok := details.(provider.ISP); ok {
			if inChina {
				result["isp"] = isp
			}
			continue
		}
		if plugin.ServiceOnly {
			if service != "" {
				return nil, fmt.Errorf("service overlap at %s: %s and %s", ip, service, name)
			}
			service = name
		} else {
			if network != "" {
				return nil, fmt.Errorf("provider overlap at %s: %s and %s", ip, network, name)
			}
			network = name
		}
		result[name] = details
	}
	if network == "" {
		network = service
	}
	if network != "" {
		result["provider"] = network
	}
	return result, nil
}

func writeProviders(raw, dir string, plugins []provider.Plugin, cn []span) (providerStats, error) {
	stats := providerStats{Entries: map[string]int{}}
	var v4, v6 []boundary
	add := func(first, last netip.Addr, owner *providerRange) {
		events := &v6
		if first.Is4() {
			events = &v4
		}
		*events = append(*events, boundary{first, owner, true})
		if after := last.Next(); after.IsValid() {
			*events = append(*events, boundary{after, owner, false})
		}
	}
	// A nil owner marks a CN boundary, splitting routes without changing BGP
	// specificity. These ranges are merged and exclude disputed registrations.
	for _, r := range cn {
		add(r.first, r.last, nil)
	}
	for i := range plugins {
		plugin := &plugins[i]
		rows, err := plugin.Read(filepath.Join(raw, plugin.Name))
		if err != nil {
			return stats, err
		}
		stats.Entries[plugin.Name] = len(rows)
		for _, row := range rows {
			add(row.Prefix.Addr(), lastIP(row.Prefix), &providerRange{plugin, row})
		}
	}

	// IPP1: counts, two sorted tables of (address, uint16 ID), then a
	// dictionary. ID 0 represents gaps, including space before the first key.
	index := []byte("IPP1")
	var rows download
	lists := providerLists{}
	ids := map[string]uint16{}
	dictionary := []json.RawMessage{json.RawMessage("null")}
	index = append(index, make([]byte, 8)...)
	for _, table := range []struct {
		events []boundary
		count  *int
	}{{v4, &stats.IPv4}, {v6, &stats.IPv6}} {
		events := table.events
		slices.SortFunc(events, func(a, b boundary) int { return a.ip.Compare(b.ip) })
		active := map[*providerRange]bool{}
		var previous uint16
		var first netip.Addr
		var current map[string]any
		flush := func(next netip.Addr) {
			if current == nil {
				return
			}
			end := intervalEnd(first, next)
			for name, details := range current {
				if isp, ok := details.(provider.ISP); ok {
					name = isp.ID
				}
				if name != "provider" {
					lists.add(name, first, end)
				}
			}
			current["start"] = first
			current["end"] = end
			rows.add(current)
		}
		inChina := false
		for i, event := range events {
			if event.owner == nil {
				inChina = event.start
			} else if event.start {
				active[event.owner] = true
			} else {
				delete(active, event.owner)
			}
			// Apply all changes at an address before deciding which ranges overlap.
			if i+1 < len(events) && events[i+1].ip == event.ip {
				continue
			}
			var id uint16
			var details map[string]any
			if len(active) > 0 {
				matches, err := providerRecord(event.ip, active, inChina)
				if err != nil {
					return stats, err
				}
				if len(matches) > 0 {
					details = matches
					record, err := json.Marshal(matches)
					if err != nil {
						return stats, err
					}
					id = ids[string(record)]
					if id == 0 {
						if len(dictionary) >= 1<<16 {
							return stats, fmt.Errorf("too many provider records")
						}
						id = uint16(len(dictionary))
						dictionary = append(dictionary, record)
						ids[string(record)] = id
					}
				}
			}
			if id != previous {
				flush(event.ip)
				first, current = event.ip, details
				index = append(index, event.ip.AsSlice()...)
				index = binary.BigEndian.AppendUint16(index, id)
				*table.count++
				previous = id
			}
		}
		flush(netip.Addr{})
	}
	binary.BigEndian.PutUint32(index[4:], uint32(stats.IPv4))
	binary.BigEndian.PutUint32(index[8:], uint32(stats.IPv6))
	metadata, err := json.Marshal(dictionary)
	if err != nil {
		return stats, err
	}
	index = append(index, metadata...)
	stats.Bytes = len(index)
	stats.Lists, err = lists.write(dir)
	if err != nil {
		return stats, err
	}
	return stats, rows.write(dir, "provider", index)
}
