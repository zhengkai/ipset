// Command providers downloads and validates all registered provider snapshots.
package main

import (
	"flag"
	"log"
	"net/http"
	"time"

	"github.com/zhengkai/ipset/plugins"
)

func main() {
	out := flag.String("out", "build/raw", "raw snapshot directory")
	previous := flag.String("previous", "", "optional previous raw snapshot")
	flag.Parse()
	client := &http.Client{Timeout: 40 * time.Second}
	for _, p := range plugins.Providers {
		if err := p.Download(client, *out, *previous); err != nil {
			log.Fatalf("[%s] %v", p.Name, err)
		}
	}
}
