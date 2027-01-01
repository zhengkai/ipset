package main

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"net/netip"
	"os"

	"golang.org/x/text/language"
	"golang.org/x/text/language/display"
)

// Country-only subset of https://maxmind.github.io/MaxMind-DB/.
// Positive edges are node numbers, zero is empty, negative edges are data.
type mmdb struct {
	nodes   [][2]int32
	offsets map[string]int32
	data    bytes.Buffer
}

func newMMDB() *mmdb { return &mmdb{nodes: make([][2]int32, 1), offsets: map[string]int32{}} }

func (db *mmdb) insert(p netip.Prefix, cc string) {
	if _, ok := db.offsets[cc]; !ok {
		db.offsets[cc] = -int32(16 + db.data.Len())
		region, _ := language.ParseRegion(cc)
		writeMap(&db.data,
			"country", fields{
				"iso_code", cc,
				"names", fields{"en", display.English.Regions().Name(region), "zh", display.SimplifiedChinese.Regions().Name(region)},
			})
	}
	b := p.Addr().As16()
	depth := p.Bits()
	if p.Addr().Is4() {
		// IPv4 is stored under ::/96 in IPv6 databases.
		b[10], b[11] = 0, 0
		depth += 96
	}
	var node int32
	for i := 0; i < depth; i++ {
		bit := b[i/8] >> (7 - i%8) & 1
		if i == depth-1 {
			db.nodes[node][bit] = db.offsets[cc]
			return
		}
		if db.nodes[node][bit] == 0 {
			db.nodes[node][bit] = int32(len(db.nodes))
			db.nodes = append(db.nodes, [2]int32{})
		}
		node = db.nodes[node][bit]
	}
}

// Ordered key-value pairs keep identical builds byte-for-byte reproducible.
type fields []any

func writeMap(b *bytes.Buffer, kv ...any) {
	b.WriteByte(7<<5 | byte(len(kv)/2))
	for _, v := range kv {
		switch x := v.(type) {
		case fields:
			writeMap(b, x...)
		case string:
			if len(x) < 29 {
				b.WriteByte(2<<5 | byte(len(x)))
			} else {
				if len(x) > 284 {
					panic("MMDB string too long")
				}
				b.WriteByte(2<<5 | 29)
				b.WriteByte(byte(len(x) - 29))
			}
			b.WriteString(x)
		case uint16:
			b.WriteByte(5<<5 | 2)
			binary.Write(b, binary.BigEndian, x)
		case uint32:
			b.WriteByte(6<<5 | 4)
			binary.Write(b, binary.BigEndian, x)
		case uint64:
			b.Write([]byte{8, 2})
			binary.Write(b, binary.BigEndian, x)
		case []string:
			b.Write([]byte{byte(len(x)), 4})
			for _, s := range x {
				b.WriteByte(2<<5 | byte(len(s)))
				b.WriteString(s)
			}
		default:
			panic("unknown MMDB field")
		}
	}
}

func (db *mmdb) write(path string, epoch int64) error {
	n := len(db.nodes)
	if n+16+db.data.Len() >= 1<<24 {
		return fmt.Errorf("MMDB exceeds 24-bit record size")
	}
	var b bytes.Buffer
	b.Grow(n*6 + db.data.Len() + 512)
	for _, node := range db.nodes {
		for _, ref := range node {
			if ref <= 0 {
				ref = int32(n) - ref
			}
			b.Write([]byte{byte(ref >> 16), byte(ref >> 8), byte(ref)})
		}
	}
	b.Write(make([]byte, 16))
	b.Write(db.data.Bytes())
	b.WriteString("\xab\xcd\xefMaxMind.com")
	writeMap(&b, "binary_format_major_version", uint16(2), "binary_format_minor_version", uint16(0),
		"build_epoch", uint64(epoch), "database_type", "Soulogic-IP2Country",
		"description", fields{"en", "IPSet RIR country data"}, "ip_version", uint16(6),
		"languages", []string{"en", "zh"}, "node_count", uint32(n), "record_size", uint16(24))
	return os.WriteFile(path, b.Bytes(), 0644)
}
