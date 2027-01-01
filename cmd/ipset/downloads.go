package main

import (
	"bytes"
	"encoding/json"
	"net/netip"
	"os"
	"path/filepath"
)

// Each download is a JSON array with one object per line. Emit only matched
// intervals, with both endpoints included, in the same order as the index.
type download struct {
	buf bytes.Buffer
	err error
}

type interval struct {
	Start netip.Addr `json:"start"`
	End   netip.Addr `json:"end"`
}

func (d *download) add(row any) {
	if d.err != nil {
		return
	}
	data, err := json.Marshal(row)
	if err != nil {
		d.err = err
		return
	}
	if d.buf.Len() == 0 {
		d.buf.WriteString("[\n")
	} else {
		d.buf.WriteString(",\n")
	}
	d.buf.Write(data)
}

func (d *download) write(dir, name string, index []byte) error {
	if d.err != nil {
		return d.err
	}
	if d.buf.Len() == 0 {
		d.buf.WriteString("[]\n")
	} else {
		d.buf.WriteString("\n]\n")
	}
	if err := os.WriteFile(filepath.Join(dir, name+".json"), d.buf.Bytes(), 0644); err != nil {
		return err
	}
	bin := filepath.Join(dir, "bin")
	if err := os.MkdirAll(bin, 0755); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(bin, name+".bin"), index, 0644)
}

// A missing next boundary means the interval runs through the last address.
func intervalEnd(first, next netip.Addr) netip.Addr {
	if next.IsValid() {
		return next.Prev()
	}
	return lastIP(netip.PrefixFrom(first, 0))
}
