// Package ris attributes observed routes to selected ARIN/APNIC networks.
// It makes no assertion about the application or the owner of the address.
package ris

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"fmt"
	"net/netip"
	"slices"
	"strconv"
	"strings"

	"github.com/zhengkai/ipset/internal/provider"
)

var networks = map[uint32]string{
	2906:  "netflix",
	37963: "alibaba", 45102: "alibaba",
	45090: "tencent", 132203: "tencent",
}

const base = "https://www.ris.ripe.net/dumps/riswhoisdump."

var Plugin = provider.Plugin{
	Name: "ris",
	Sources: map[string]string{
		"IPv4.gz": base + "IPv4.gz", "IPv6.gz": base + "IPv6.gz",
		"asn.txt": "https://ftp.ripe.net/ripe/asnames/asn.txt",
	},
	Parse: parse, Match: match,
}

func parse(files map[string][]byte) ([]provider.Entry, error) {
	if _, err := Names(files["asn.txt"]); err != nil {
		return nil, err
	}
	var rows []provider.Entry
	for _, file := range []string{"IPv4.gz", "IPv6.gz"} {
		routes, err := readDump(files[file], file == "IPv4.gz")
		if err != nil {
			return nil, fmt.Errorf("%s: %w", file, err)
		}
		rows = append(rows, routes...)
	}
	return rows, nil
}

// RISwhois lists routes in address order, less specific first. Retain only
// selected routes and their subprefixes. An unrelated more specific route
// or an ambiguous origin must carve a hole in the surrounding attribution.
func readDump(data []byte, v4 bool) ([]provider.Entry, error) {
	var out []provider.Entry
	var outer netip.Prefix
	err := Walk(data, v4, func(current netip.Prefix, origins []uint32) {
		if !outer.Contains(current.Addr()) {
			if !slices.ContainsFunc(origins, func(asn uint32) bool { return networks[asn] != "" }) {
				return
			}
			outer = current
		}
		// An unsupported more specific prefix still masks its parent.
		if len(origins) == 0 {
			out = append(out, provider.Entry{Prefix: current})
		}
		for _, asn := range origins {
			out = append(out, provider.Entry{Prefix: current, ASN: asn})
		}
	})
	if err == nil && len(out) == 0 {
		err = fmt.Errorf("no selected routes")
	}
	return out, err
}

// Walk visits each non-default prefix, less specific first at equal addresses.
// Empty or ambiguous origins mask parent routes. The slice is reused.
func Walk(data []byte, v4 bool, visit func(netip.Prefix, []uint32)) error {
	in, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return err
	}
	defer in.Close()
	var current netip.Prefix
	var origins []uint32
	var ended bool
	flush := func() {
		if current.IsValid() && current.Bits() != 0 {
			slices.Sort(origins)
			visit(current, slices.Compact(origins))
		}
	}
	scanner := bufio.NewScanner(in)
	for scanner.Scan() {
		line := scanner.Text()
		if line == "% End of dump" {
			ended = true
		}
		if line == "" || line[0] == '%' {
			continue
		}
		as, rest, ok := strings.Cut(line, "\t")
		cidr, count, _ := strings.Cut(rest, "\t")
		peers, err := strconv.Atoi(count)
		if !ok || err != nil || peers < 0 || ended {
			return fmt.Errorf("bad route %q", line)
		}
		p, err := netip.ParsePrefix(cidr)
		if err != nil || p.Addr().Is4() != v4 || p != p.Masked() {
			return fmt.Errorf("bad prefix %q", cidr)
		}
		if current != p {
			if p.Addr().Less(current.Addr()) || (p.Addr() == current.Addr() && p.Bits() < current.Bits()) {
				return fmt.Errorf("unsorted prefix %s", p)
			}
			flush()
			current = p
			origins = origins[:0]
		}
		// Ignore isolated observations. An AS set counts as an unknown origin.
		if peers >= 10 && p.Addr().IsGlobalUnicast() && !p.Addr().IsPrivate() {
			n, err := strconv.ParseUint(as, 10, 32)
			// AS_TRANS and private or reserved origin numbers cannot identify a public network.
			if err != nil || n == 23456 || (n >= 64512 && n <= 65535) || n >= 4200000000 {
				n = 0
			}
			origins = append(origins, uint32(n))
		}
	}
	if err := scanner.Err(); err != nil {
		return err
	}
	flush()
	if !ended || !current.IsValid() {
		return fmt.Errorf("empty or incomplete routing dump")
	}
	return nil
}

func match(rows []provider.Entry) (string, any) {
	bits := 0
	for _, r := range rows {
		bits = max(bits, r.Prefix.Bits())
	}
	var name string
	var asns []uint32
	for _, r := range rows {
		if r.Prefix.Bits() != bits {
			continue
		}
		network := networks[r.ASN]
		if network == "" || (name != "" && name != network) {
			return "", nil
		}
		name = network
		asns = append(asns, r.ASN)
	}
	const source = "RIPE RIS"
	for _, network := range chinaNetworks {
		if name == network.id {
			return "isp", provider.ISP{ID: name, Name: network.ispName, Source: source}
		}
	}
	slices.Sort(asns)
	asns = slices.Compact(asns)
	route := provider.Route{Source: source}
	if len(asns) == 1 {
		route.ASN = asns[0]
	} else {
		route.ASNs = asns
	}
	return name, route
}
