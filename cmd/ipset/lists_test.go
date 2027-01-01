package main

import (
	"archive/zip"
	"bytes"
	"io"
	"net/netip"
	"os"
	"path/filepath"
	"testing"
)

func TestProviderDownloads(t *testing.T) {
	dir := t.TempDir()
	lists := providerLists{}
	ip := netip.MustParseAddr
	lists.add("a", ip("192.0.2.0"), ip("192.0.2.1"))
	lists.add("a", ip("192.0.2.2"), ip("192.0.2.3"))
	lists.add("a", ip("192.0.2.5"), ip("192.0.2.5"))
	lists.add("b", ip("ffff:ffff:ffff:ffff:ffff:ffff:ffff:fffe"), ip("ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff"))
	if _, err := lists.write(dir); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "providers")
	bundle, err := zip.OpenReader(filepath.Join(path, "ipset-providers.zip"))
	if err != nil {
		t.Fatal(err)
	}
	defer bundle.Close()
	want := map[string]string{"a.txt": "192.0.2.0/30\n192.0.2.5/32\n", "b.txt": "ffff:ffff:ffff:ffff:ffff:ffff:ffff:fffe/127\n"}
	for _, f := range bundle.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		b, err := io.ReadAll(r)
		r.Close()
		if err != nil || string(b) != want[f.Name] {
			t.Fatalf("unexpected download %s: %s (%v)", f.Name, b, err)
		}
		plain, err := os.ReadFile(filepath.Join(path, f.Name))
		if err != nil || !bytes.Equal(plain, b) {
			t.Fatalf("%s differs from archive: %v", f.Name, err)
		}
		delete(want, f.Name)
	}
	if len(want) != 0 {
		t.Fatal("missing downloads", want)
	}
}
