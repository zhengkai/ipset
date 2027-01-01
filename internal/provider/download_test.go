package provider_test

import (
	"bytes"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/zhengkai/ipset/plugins/google"
)

type transport struct{}

func (transport) RoundTrip(r *http.Request) (*http.Response, error) {
	text := "{}"
	if strings.HasSuffix(r.URL.Path, "goog.json") {
		text = `{"prefixes":[{"ipv4Prefix":"192.0.2.0/24"}]}`
	}
	return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(text))}, nil
}

func TestReuseWholeSnapshot(t *testing.T) {
	client := &http.Client{Transport: transport{}}
	old := filepath.Join("..", "..", "test", "fixtures")
	dir := t.TempDir()
	if err := google.Plugin.Download(client, dir, ""); err == nil {
		t.Fatal("accepted empty cloud list")
	}
	if err := google.Plugin.Download(client, dir, old); err != nil {
		t.Fatal(err)
	}
	for name := range google.Plugin.Sources {
		want, err := os.ReadFile(filepath.Join(old, "google", name))
		if err != nil {
			t.Fatal(err)
		}
		got, err := os.ReadFile(filepath.Join(dir, "google", name))
		if err != nil || !bytes.Equal(got, want) {
			t.Fatalf("did not restore %s: %v", name, err)
		}
	}
}
