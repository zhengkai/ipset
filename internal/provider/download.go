package provider

import (
	"bytes"
	"compress/gzip"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func unpack(data []byte) ([]byte, error) {
	r, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	defer r.Close()
	const max = 64 << 20
	text, err := io.ReadAll(io.LimitReader(r, max+1))
	if err != nil {
		return nil, err
	}
	if len(text) == 0 || len(text) > max {
		return nil, fmt.Errorf("invalid uncompressed size %d", len(text))
	}
	return text, nil
}

// ReadSource also accepts snapshots made before gzip sources were stored as text.
func (p Plugin) ReadSource(dir, name string) ([]byte, error) {
	path := filepath.Join(dir, name)
	b, err := os.ReadFile(path)
	if !os.IsNotExist(err) || !strings.HasSuffix(p.Sources[name], ".gz") {
		return b, err
	}
	b, err = os.ReadFile(path + ".gz")
	if err != nil {
		return nil, err
	}
	return unpack(b)
}

func download(client *http.Client, url string) ([]byte, error) {
	start := time.Now()
	resp, err := client.Get(url)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %s", resp.Status)
	}
	const max = 16 << 20
	b, err := io.ReadAll(io.LimitReader(resp.Body, max+1))
	if err != nil {
		return nil, err
	}
	if len(b) == 0 || len(b) > max {
		return nil, fmt.Errorf("invalid response size %d", len(b))
	}
	log.Printf("%s HTTP %d bytes=%d elapsed=%s", url, resp.StatusCode, len(b), time.Since(start).Round(time.Millisecond))
	if strings.HasSuffix(url, ".gz") {
		return unpack(b)
	}
	return b, nil
}

func (p Plugin) fetch(client *http.Client, dir string) error {
	for name, url := range p.Sources {
		var err error
		for attempt := 1; attempt <= 3; attempt++ {
			log.Printf("[%s] attempt %d/3 GET %s", p.Name, attempt, url)
			var b []byte
			b, err = download(client, url)
			if err == nil && p.Resolve != nil {
				var file string
				file, err = p.Resolve(b)
				if err == nil {
					log.Printf("[%s] GET %s", p.Name, file)
					b, err = download(client, file)
				}
			}
			if err == nil {
				if err = os.WriteFile(filepath.Join(dir, name), b, 0644); err != nil {
					return err
				}
				break
			}
			log.Printf("[%s] %v", p.Name, err)
			if attempt < 3 {
				time.Sleep(time.Second * time.Duration(attempt))
			}
		}
		if err != nil {
			return err
		}
	}
	_, err := p.Read(dir)
	return err
}

// A multi-file plugin is refreshed as a unit. Never mix an old cloud.json
// with a new goog.json if one of the two requests fails.
func (p Plugin) Download(client *http.Client, raw, previous string) error {
	dir := filepath.Join(raw, p.Name)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	if err := p.fetch(client, dir); err != nil {
		if previous == "" {
			return err
		}
		old := filepath.Join(previous, p.Name)
		if _, oldErr := p.Read(old); oldErr != nil {
			return fmt.Errorf("%w (no usable previous snapshot: %v)", err, oldErr)
		}
		log.Printf("WARNING [%s] reusing previous snapshot: %v", p.Name, err)
		for name := range p.Sources {
			b, err := p.ReadSource(old, name)
			if err != nil {
				return err
			}
			if err = os.WriteFile(filepath.Join(dir, name), b, 0644); err != nil {
				return err
			}
		}
	}
	return nil
}
