package main

import (
	"bufio"
	"encoding/binary"
	"fmt"
	"net/netip"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

var registries = []string{"afrinic", "apnic", "arin", "lacnic", "ripencc"}

type span struct {
	first, last netip.Addr
	cc          string
}

func country(cc string) bool {
	return len(cc) == 2 && cc[0] >= 'A' && cc[0] <= 'Z' && cc[1] >= 'A' && cc[1] <= 'Z'
}

func lines(path string, visit func(string) error) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	s := bufio.NewScanner(f)
	for n := 1; s.Scan(); n++ {
		line := strings.TrimSpace(s.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if err := visit(line); err != nil {
			return fmt.Errorf("%s:%d: %w", path, n, err)
		}
	}
	return s.Err()
}

func allocation(cc, family, start, size string) (span, error) {
	ip, err := netip.ParseAddr(start)
	if err != nil || ip.Zone() != "" || ip.Is4() != (family == "ipv4") {
		return span{}, fmt.Errorf("invalid %s address %q", family, start)
	}
	n, err := strconv.ParseUint(size, 10, 64)
	if err != nil {
		return span{}, err
	}
	if ip.Is4() {
		b := ip.As4()
		x := uint64(binary.BigEndian.Uint32(b[:]))
		if n == 0 || n > 1<<32-x {
			return span{}, fmt.Errorf("invalid IPv4 count %d", n)
		}
		binary.BigEndian.PutUint32(b[:], uint32(x+n-1))
		return span{ip, netip.AddrFrom4(b), cc}, nil
	}
	p := netip.PrefixFrom(ip, int(n))
	if n > 128 || p.Masked() != p {
		return span{}, fmt.Errorf("invalid IPv6 prefix %s/%d", ip, n)
	}
	return span{ip, lastIP(p), cc}, nil
}

func readRegistry(path, name string) ([]span, error) {
	var out []span
	totals := map[string]int{}
	seen := map[string]int{}
	usable := map[string]int{}
	err := lines(path, func(line string) error {
		f := strings.Split(line, "|")
		if len(f) < 6 {
			return fmt.Errorf("short record")
		}
		if f[0] != name {
			if f[1] == name && strings.HasPrefix(f[0], "2") {
				return nil
			}
			return fmt.Errorf("expected %s, got %q", name, f[0])
		}
		family := f[2]
		if family == "asn" {
			return nil
		}
		if family != "ipv4" && family != "ipv6" {
			return fmt.Errorf("unknown type %q", family)
		}
		if f[5] == "summary" {
			count, err := strconv.Atoi(f[4])
			if err != nil || count < 1 || totals[family] != 0 {
				return fmt.Errorf("invalid %s summary", family)
			}
			totals[family] = count
			return nil
		}
		if len(f) < 7 {
			return fmt.Errorf("missing status")
		}
		seen[family]++
		cc := strings.ToUpper(f[1])
		switch strings.ToLower(f[6]) {
		case "available", "reserved":
			return nil
		case "allocated", "assigned", "legacy":
		default:
			return fmt.Errorf("unknown status %q", f[6])
		}
		if cc == "" || cc == "*" || cc == "XX" || cc == "ZZ" {
			return nil
		}
		if !country(cc) {
			return fmt.Errorf("invalid country %q", cc)
		}
		r, err := allocation(cc, family, f[3], f[4])
		if err != nil {
			return err
		}
		usable[family]++
		out = append(out, r)
		return nil
	})
	if err != nil {
		return nil, err
	}
	for _, v := range []string{"ipv4", "ipv6"} {
		if seen[v] != totals[v] || usable[v] == 0 {
			return nil, fmt.Errorf("%s %s: received %d, expected %d, usable %d", path, v, seen[v], totals[v], usable[v])
		}
	}
	return out, nil
}

// The old dist branch lost the original address counts. Use only aligned
// prefixes for local comparisons, never as input to the scheduled build.
func legacy(dir string) ([]span, error) {
	var out []span
	skipped := 0
	for _, family := range []string{"ipv4", "ipv6"} {
		files, err := filepath.Glob(filepath.Join(dir, family, "??.txt"))
		if err != nil || len(files) == 0 {
			return nil, fmt.Errorf("no CIDR files for %s", family)
		}
		for _, path := range files {
			cc := strings.ToUpper(filepath.Base(path)[:2])
			if !country(cc) {
				return nil, fmt.Errorf("invalid file %s", path)
			}
			err := lines(path, func(line string) error {
				p, err := netip.ParsePrefix(line)
				if err != nil || p.Addr().Is4() != (family == "ipv4") {
					return fmt.Errorf("invalid prefix %q", line)
				}
				if p.Masked() != p {
					skipped++
					return nil
				}
				out = append(out, span{p.Addr(), lastIP(p), cc})
				return nil
			})
			if err != nil {
				return nil, err
			}
		}
	}
	fmt.Fprintf(os.Stderr, "Legacy benchmark only: skipped %d unaligned prefixes\n", skipped)
	return out, nil
}
