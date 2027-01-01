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

func writeFamily(dir, family string, ranges []span, db *mmdb) (stats, error) {
	s := stats{Ranges: len(ranges)}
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
	var rows download
	var index bytes.Buffer
	index.WriteString("IPS1")
	index.Write([]byte{version, byte(s.KeyBytes), 0, 0})
	entry := func(a netip.Addr, cc string) {
		index.Write(a.AsSlice()[:s.KeyBytes])
		index.WriteString(cc)
	}
	for i, r := range ranges {
		rows.add(struct {
			interval
			Country string `json:"country"`
		}{interval{r.first, r.last}, r.cc})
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
	return s, rows.write(dir, family, index.Bytes())
}

// Both the manifest and MMDB carry the snapshot time. Reuse it when the
// published lookup tables match, even if the raw files have new timestamps.
func snapshotTime(previous, dir string, epoch int64) (int64, error) {
	if previous == "" {
		return epoch, nil
	}
	for _, name := range []string{"ipv4.bin", "ipv6.bin", "provider.bin", "asn4.bin", "asn6.bin"} {
		before, err := os.ReadFile(filepath.Join(previous, "bin", name))
		if os.IsNotExist(err) {
			// The previous release may predate the bin/ directory.
			before, err = os.ReadFile(filepath.Join(previous, name))
		}
		if os.IsNotExist(err) {
			return epoch, nil
		}
		if err != nil {
			return 0, err
		}
		after, err := os.ReadFile(filepath.Join(dir, "bin", name))
		if err != nil {
			return 0, err
		}
		if !bytes.Equal(before, after) {
			return epoch, nil
		}
	}
	data, err := os.ReadFile(filepath.Join(previous, "manifest.json"))
	if err != nil {
		return 0, err
	}
	var snapshot struct{ Updated time.Time }
	if err := json.Unmarshal(data, &snapshot); err != nil || snapshot.Updated.IsZero() {
		return 0, fmt.Errorf("invalid previous snapshot time in %s", previous)
	}
	return snapshot.Updated.Unix(), nil
}

func build(raw, old, dir, previous string, epoch int64) error {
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
	manifest := map[string]any{"legacy": old != ""}
	enabled := plugins.Providers
	if old != "" {
		enabled = nil
	}
	byFamily := map[string][]span{}
	for _, r := range input {
		v := "ipv6"
		if r.first.Is4() {
			v = "ipv4"
		}
		byFamily[v] = append(byFamily[v], r)
	}
	var cn []span
	for _, v := range []string{"ipv4", "ipv6"} {
		ranges, conflicts := merge(byFamily[v])
		for _, r := range ranges {
			if r.cc == "CN" {
				cn = append(cn, r)
			}
		}
		s, err := writeFamily(dir, v, ranges, db)
		if err != nil {
			return err
		}
		s.Conflicts = conflicts
		manifest[v] = s
	}
	providers, err := writeProviders(raw, dir, enabled, cn)
	if err != nil {
		return err
	}
	manifest["providers"] = providers
	asns, err := writeASNs(raw, dir, old != "")
	if err != nil {
		return err
	}
	manifest["asn"] = asns
	epoch, err = snapshotTime(previous, dir, epoch)
	if err != nil {
		return err
	}
	manifest["updated"] = time.Unix(epoch, 0).UTC()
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
	previous := flag.String("previous", "", "published indexes and manifest for snapshot time reuse")
	epoch := flag.Int64("epoch", time.Now().Unix(), "build time in Unix seconds")
	flag.Parse()
	if err := build(*raw, *old, *out, *previous, *epoch); err != nil {
		log.Fatal(err)
	}
}
