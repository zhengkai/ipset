package main

import (
	"bytes"
	"net/netip"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestCIDRs(t *testing.T) {
	for _, tc := range []struct{ start, count, want string }{
		{"1.0.0.3", "10", "1.0.0.3/32 1.0.0.4/30 1.0.0.8/30 1.0.0.12/32"},
		{"0.0.0.0", "4294967296", "0.0.0.0/0"},
		{"255.255.255.255", "1", "255.255.255.255/32"},
		{"2001:db8::", "32", "2001:db8::/32"},
		{"ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff", "128", "ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff/128"},
	} {
		family := "ipv4"
		if strings.Contains(tc.start, ":") {
			family = "ipv6"
		}
		r, err := allocation("CN", family, tc.start, tc.count)
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		r.prefixes(func(p netip.Prefix) { got = append(got, p.String()) })
		if strings.Join(got, " ") != tc.want {
			t.Errorf("%v: %v", tc, got)
		}
	}
	for _, tc := range [][3]string{{"ipv4", "255.255.255.255", "2"}, {"ipv4", "1.2.3.4", "0"}, {"ipv4", "::", "8"}, {"ipv6", "2001:db8::1", "64"}, {"ipv6", "::", "129"}} {
		if _, err := allocation("CN", tc[0], tc[1], tc[2]); err == nil {
			t.Errorf("accepted %v", tc)
		}
	}
}

func TestMerge(t *testing.T) {
	ip := func(x byte) netip.Addr { return netip.AddrFrom4([4]byte{1, 2, 3, x}) }
	got, n := merge([]span{{ip(4), ip(7), "CN"}, {ip(1), ip(3), "CN"}, {ip(5), ip(6), "US"}, {ip(3), ip(5), "CN"}, {ip(9), ip(9), "CN"}})
	want := []span{{ip(1), ip(4), "CN"}, {ip(7), ip(7), "CN"}, {ip(9), ip(9), "CN"}}
	if !slices.Equal(got, want) || n == 0 {
		t.Fatalf("%v %d", got, n)
	}
}

func TestRegistry(t *testing.T) {
	const valid = `# RIR sample
2|arin|123|3|20270101|20270101|+0000
arin|*|ipv4|*|2|summary
arin|*|ipv6|*|1|summary
arin|US|ipv4|8.8.8.0|256|19921201|allocated|id
arin||ipv4|127.0.0.0|16777216|19921201|reserved
arin|US|ipv6|2001:4860::|32|20100101|assigned
`
	path := filepath.Join(t.TempDir(), "arin.txt")
	for i, data := range []string{valid, strings.Replace(valid, "|2|summary", "|3|summary", 1), strings.Replace(valid, "|US|", "|XXX|", 1), valid + "bad\n", strings.ReplaceAll(valid, "arin", "apnic")} {
		if err := os.WriteFile(path, []byte(data), 0644); err != nil {
			t.Fatal(err)
		}
		r, err := readRegistry(path, "arin")
		if i == 0 && (err != nil || len(r) != 2) {
			t.Fatalf("%v %v", r, err)
		}
		if i > 0 && err == nil {
			t.Errorf("accepted invalid snapshot %d", i)
		}
	}
}

func TestBinary(t *testing.T) {
	dir := t.TempDir()
	db := newMMDB()
	ip := netip.MustParseAddr
	in := []span{{ip("1.1.1.0"), ip("1.1.1.4"), "AU"}, {ip("1.1.1.8"), ip("1.1.1.9"), "CN"}}
	if _, err := writeFamily(dir, "ipv4", in, db); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(dir, "bin", "ipv4.bin"))
	if err != nil || !bytes.Equal(data, []byte("IPS1\x04\x04\x00\x00\x01\x01\x01\x00AU\x01\x01\x01\x05XX\x01\x01\x01\x08CN\x01\x01\x01\x0aXX")) {
		t.Fatalf("%x %v", data, err)
	}
	for _, width := range []int{8, 16} {
		r := span{ip("2400::"), ip("2400::ffff:ffff:ffff:ffff"), "AU"}
		if width == 16 {
			r.last = r.last.Prev()
		}
		s, err := writeFamily(t.TempDir(), "ipv6", []span{r}, newMMDB())
		if err != nil || s.KeyBytes != width {
			t.Fatalf("%+v %v", s, err)
		}
	}
}

// Decode the serialized 24-bit edges independently from the tree in memory.
func TestMMDB(t *testing.T) {
	db := newMMDB()
	db.insert(netip.MustParsePrefix("8.8.8.0/24"), "US")
	db.insert(netip.MustParsePrefix("2001:db8::/32"), "CN")
	path := filepath.Join(t.TempDir(), "country.mmdb")
	if err := db.write(path, 1234); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	n := len(db.nodes)
	records, metadata, ok := bytes.Cut(raw[n*6+16:], []byte("\xab\xcd\xefMaxMind.com"))
	if !bytes.Equal(raw[n*6:n*6+16], make([]byte, 16)) || !ok {
		t.Fatal("invalid MMDB structure")
	}
	const record = "\xe1\x47country\xe1\x48iso_code\x42"
	if string(records) != record+"US"+record+"CN" || !bytes.Contains(metadata, []byte("\x49languages\x00\x04")) {
		t.Fatal("expected only country.iso_code and an empty language list")
	}
	for ip, want := range map[string]string{"::808:808": "US", "::808:900": "", "2001:db8:abcd::1": "CN", "2001:db9::": ""} {
		addr := netip.MustParseAddr(ip).As16()
		node := 0
		for bit := 0; bit < 128 && node < n; bit++ {
			side := addr[bit/8] >> (7 - bit%8) & 1
			offset := node*6 + int(side)*3
			node = int(raw[offset])<<16 | int(raw[offset+1])<<8 | int(raw[offset+2])
		}
		if want == "" && node == n {
			continue
		}
		offset := node - n - 16
		if want == "" || offset < 0 || offset >= len(records) || !bytes.HasPrefix(records[offset:], []byte(record+want)) {
			t.Errorf("unexpected MMDB record for %s", ip)
		}
	}
}
