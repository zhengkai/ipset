package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/zhengkai/ipset/plugins"
)

type stats struct {
	Ranges    int `json:"ranges"`
	Countries int `json:"countries"`
	Prefixes  int `json:"prefixes"`
	Bytes     int `json:"bytes"`
	KeyBytes  int `json:"keyBytes"`
	Conflicts int `json:"conflicts"`
}

func writeFamily(dir, family string, input []span, db *mmdb) (stats, error) {
	ranges, conflicts := merge(input)
	s := stats{Ranges: len(ranges), Conflicts: conflicts}
	if len(ranges) == 0 {
		return s, fmt.Errorf("no %s data", family)
	}
	path := filepath.Join(dir, family)
	if err := os.Mkdir(path, 0755); err != nil {
		return s, err
	}
	version := byte(4)
	s.KeyBytes = 4
	if family == "ipv6" {
		// MMDB uses ::/96 for IPv4. An IPv6 allocation here would replace that subtree.
		if ranges[0].first.Less(netip.MustParseAddr("::1:0:0")) {
			return s, fmt.Errorf("IPv6 allocation overlaps the MMDB IPv4 subtree")
		}
		version = 6
		s.KeyBytes = 8
		for _, r := range ranges {
			start, end := r.first.As16(), r.last.As16()
			if binary.BigEndian.Uint64(start[8:]) != 0 || binary.BigEndian.Uint64(end[8:]) != ^uint64(0) {
				s.KeyBytes = 16
				break
			}
		}
	}
	files := map[string]*bytes.Buffer{}
	var index bytes.Buffer
	index.WriteString("IPS1")
	index.Write([]byte{version, byte(s.KeyBytes), 0, 0})
	entry := func(a netip.Addr, cc string) {
		index.Write(a.AsSlice()[:s.KeyBytes])
		index.WriteString(cc)
	}
	for i, r := range ranges {
		entry(r.first, r.cc)
		if next := r.last.Next(); next.IsValid() && (i+1 == len(ranges) || ranges[i+1].first != next) {
			entry(next, "XX")
		}
		if files[r.cc] == nil {
			files[r.cc] = new(bytes.Buffer)
		}
		r.prefixes(func(p netip.Prefix) {
			fmt.Fprintln(files[r.cc], p)
			s.Prefixes++
			db.insert(p, r.cc)
		})
	}
	for cc, b := range files {
		if err := os.WriteFile(filepath.Join(path, strings.ToLower(cc)+".txt"), b.Bytes(), 0644); err != nil {
			return s, err
		}
	}
	s.Countries = len(files)
	s.Bytes = index.Len()
	return s, os.WriteFile(path+".bin", index.Bytes(), 0644)
}

func build(raw, old, dir string, epoch int64) error {
	var input []span
	if old != "" {
		records, err := legacy(old)
		if err != nil {
			return err
		}
		input = records
	} else {
		for _, name := range registries {
			records, err := readRegistry(filepath.Join(raw, name+".txt"), name)
			if err != nil {
				return err
			}
			input = append(input, records...)
		}
	}
	if err := os.MkdirAll(filepath.Dir(dir), 0755); err != nil {
		return err
	}
	if err := os.Mkdir(dir, 0755); err != nil {
		return err
	}
	db := newMMDB()
	manifest := map[string]any{"updated": time.Unix(epoch, 0).UTC(), "legacy": old != ""}
	enabled := plugins.Providers
	if old != "" {
		enabled = nil
	}
	providers, err := writeProviders(raw, dir, enabled)
	if err != nil {
		return err
	}
	manifest["providers"] = providers
	byFamily := map[string][]span{}
	for _, r := range input {
		v := "ipv6"
		if r.first.Is4() {
			v = "ipv4"
		}
		byFamily[v] = append(byFamily[v], r)
	}
	for _, v := range []string{"ipv4", "ipv6"} {
		s, err := writeFamily(dir, v, byFamily[v], db)
		if err != nil {
			return err
		}
		manifest[v] = s
	}
	if err := db.write(filepath.Join(dir, "country.mmdb"), epoch); err != nil {
		return err
	}
	data, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return err
	}
	fmt.Println(string(data))
	return os.WriteFile(filepath.Join(dir, "manifest.json"), append(data, '\n'), 0644)
}

func main() {
	raw := flag.String("raw", "build/raw", "directory with RIR and provider snapshots")
	old := flag.String("legacy", "", "local benchmark only: old dist directory")
	out := flag.String("out", "build/data", "new directory for generated files")
	epoch := flag.Int64("epoch", time.Now().Unix(), "build time in Unix seconds")
	flag.Parse()
	if err := build(*raw, *old, *out, *epoch); err != nil {
		log.Fatal(err)
	}
}
