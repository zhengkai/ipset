package main

import (
	"bytes"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/zhengkai/ipset/internal/provider"
	"github.com/zhengkai/ipset/plugins/aws"
	"github.com/zhengkai/ipset/plugins/microsoft"
	"github.com/zhengkai/ipset/plugins/openai"
)

func TestProviderIndex(t *testing.T) {
	raw := filepath.Join("..", "..", "test", "fixtures")
	dir := t.TempDir()
	enabled := []provider.Plugin{aws.Plugin, microsoft.Plugin, openai.Plugin}
	buildIndex := func() []byte {
		t.Helper()
		stats, err := writeProviders(raw, dir, enabled, nil)
		if err != nil {
			t.Fatal(err)
		}
		b, err := os.ReadFile(filepath.Join(dir, "bin", "provider.bin"))
		if err != nil || stats.Bytes != len(b) || stats.IPv4 == 0 || stats.IPv6 == 0 {
			t.Fatalf("%+v: %v", stats, err)
		}
		return b
	}
	if !bytes.Equal(buildIndex(), buildIndex()) {
		t.Fatal("unstable index")
	}
	other := provider.Plugin{Name: "other", Match: func([]provider.Entry) (string, any) { return "other", nil }, Parse: func(map[string][]byte) ([]provider.Entry, error) {
		return []provider.Entry{{Prefix: netip.MustParsePrefix("10.0.1.1/32")}}, nil
	}}
	if _, err := writeProviders(raw, dir, append(enabled, other), nil); err == nil || !strings.Contains(err.Error(), "overlap at 10.0.1.1") {
		t.Fatalf("want overlap, got %v", err)
	}
}
