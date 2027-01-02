package main

import (
	"encoding/binary"
	"fmt"
	"net/netip"
	"os"
	"path/filepath"

	"github.com/zhengkai/ipset/plugins/ris"
)

type asnStats struct {
	Bytes      int `json:"bytes"`
	Boundaries int `json:"boundaries"`
	Records    int `json:"records"`
}

func writeASNs(raw, dir string, legacy bool) (map[string]asnStats, error) {
	var names map[uint32]string
	if !legacy {
		file, err := os.ReadFile(filepath.Join(raw, "ris", "asn.txt"))
		if err != nil {
			return nil, err
		}
		names, err = ris.Names(file)
		if err != nil {
			return nil, err
		}
	}
	stats := map[string]asnStats{}
	for _, family := range []int{4, 6} {
		key := fmt.Sprintf("asn%d", family)
		var dump []byte
		var err error
		if !legacy {
			dump, err = ris.Plugin.ReadSource(filepath.Join(raw, "ris"), fmt.Sprintf("IPv%d", family))
			if err != nil {
				return nil, err
			}
		}
		var rows download
		data, s, err := asnIndex(family, dump, names, &rows)
		if err != nil {
			return nil, err
		}
		if err = rows.write(dir, key, data); err != nil {
			return nil, err
		}
		stats[key] = s
	}
	return stats, nil
}

// ASN1 is a sorted boundary table with uint32 offsets into a binary dictionary.
// Offset zero is a gap. Readers decode only the record for the requested IP.
func asnIndex(family int, dump []byte, names map[uint32]string, rows *download) ([]byte, asnStats, error) {
	width := 4
	if family == 6 {
		width = 16
	}
	index := []byte{'A', 'S', 'N', '1', byte(family), byte(width), 0, 0, 0, 0, 0, 0}
	dict := []byte{0}
	offsets := map[string]uint32{}
	type origin struct {
		Number uint32  `json:"number"`
		Name   *string `json:"name"`
	}
	records := map[uint32][]origin{}
	var key []byte
	record := func(origins []uint32) uint32 {
		if len(origins) == 0 || origins[0] == 0 {
			return 0
		}
		key = key[:0]
		for _, asn := range origins {
			key = binary.BigEndian.AppendUint32(key, asn)
		}
		if offset := offsets[string(key)]; offset != 0 {
			return offset
		}
		offset := uint32(len(dict))
		offsets[string(key)] = offset
		dict = binary.BigEndian.AppendUint16(dict, uint16(len(origins)))
		values := make([]origin, len(origins))
		for i, asn := range origins {
			name := names[asn]
			values[i].Number = asn
			if name != "" {
				values[i].Name = &name
			}
			dict = binary.BigEndian.AppendUint32(dict, asn)
			dict = binary.BigEndian.AppendUint16(dict, uint16(len(name)))
			dict = append(dict, name...)
		}
		records[offset] = values
		return offset
	}
	// Prefixes arrive in network order. A child temporarily overrides the
	// parent, including when the child has no sufficiently observed origin.
	type route struct {
		last   netip.Addr
		offset uint32
	}
	var stack []route
	var cursor netip.Addr
	var previous uint32
	var first netip.Addr
	flush := func(next netip.Addr) {
		if previous == 0 {
			return
		}
		row := struct {
			interval
			ASN  *origin  `json:"asn,omitempty"`
			ASNs []origin `json:"asns,omitempty"`
		}{interval: interval{first, intervalEnd(first, next)}}
		values := records[previous]
		if len(values) == 1 {
			row.ASN = &values[0]
		} else {
			row.ASNs = values
		}
		rows.add(row)
	}
	advance := func(next netip.Addr) {
		if cursor.IsValid() && cursor != next {
			var offset uint32
			if n := len(stack); n > 0 {
				offset = stack[n-1].offset
			}
			if offset != previous {
				flush(cursor)
				first = cursor
				index = append(index, cursor.AsSlice()...)
				index = binary.BigEndian.AppendUint32(index, offset)
				previous = offset
			}
		}
		cursor = next
	}
	closeBefore := func(next netip.Addr) {
		for len(stack) > 0 {
			top := stack[len(stack)-1]
			if next.IsValid() && !top.last.Less(next) {
				break
			}
			advance(top.last.Next())
			stack = stack[:len(stack)-1]
		}
		advance(next)
	}
	if dump != nil {
		err := ris.Walk(dump, family == 4, func(p netip.Prefix, origins []uint32) {
			closeBefore(p.Addr())
			stack = append(stack, route{lastIP(p), record(origins)})
		})
		if err != nil {
			return nil, asnStats{}, err
		}
		closeBefore(netip.Addr{})
		flush(netip.Addr{})
		if len(offsets) == 0 {
			return nil, asnStats{}, fmt.Errorf("no IPv%d origins", family)
		}
	}
	count := (len(index) - 12) / (width + 4)
	binary.BigEndian.PutUint32(index[8:], uint32(count))
	index = append(index, dict...)
	return index, asnStats{len(index), count, len(offsets)}, nil
}
