package provider_test

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/zhengkai/ipset/plugins/google"
	"github.com/zhengkai/ipset/plugins/ris"
)

type transport map[string][]byte

func (files transport) RoundTrip(r *http.Request) (*http.Response, error) {
	return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(files[r.URL.String()]))}, nil
}

func TestRISSnapshotText(t *testing.T) {
	old := t.TempDir()
	if err := os.Mkdir(filepath.Join(old, "ris"), 0755); err != nil {
		t.Fatal(err)
	}
	files := transport{}
	want := map[string][]byte{}
	for name, url := range ris.Plugin.Sources {
		data, err := os.ReadFile(filepath.Join("..", "..", "test", "fixtures", "ris", name))
		if err != nil {
			t.Fatal(err)
		}
		want[name] = data
		if strings.HasSuffix(url, ".gz") {
			var b bytes.Buffer
			w := gzip.NewWriter(&b)
			if _, err := w.Write(data); err != nil {
				t.Fatal(err)
			}
			if err := w.Close(); err != nil {
				t.Fatal(err)
			}
			data = b.Bytes()
			name += ".gz"
		}
		files[url] = data
		if err := os.WriteFile(filepath.Join(old, "ris", name), data, 0644); err != nil {
			t.Fatal(err)
		}
	}
	for _, previous := range []string{"", old} {
		if previous != "" {
			files[ris.Plugin.Sources["asn.txt"]] = []byte("invalid")
		}
		out := t.TempDir()
		if err := ris.Plugin.Download(&http.Client{Transport: files}, out, previous); err != nil {
			t.Fatal(err)
		}
		for name, data := range want {
			got, err := os.ReadFile(filepath.Join(out, "ris", name))
			if err != nil || !bytes.Equal(got, data) {
				t.Fatalf("expected original text for %s: %v", name, err)
			}
		}
	}
}

func TestReuseWholeSnapshot(t *testing.T) {
	client := &http.Client{Transport: transport{
		google.Plugin.Sources["cloud.json"]: []byte("{}"),
		google.Plugin.Sources["goog.json"]:  []byte(`{"prefixes":[{"ipv4Prefix":"192.0.2.0/24"}]}`),
	}}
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
