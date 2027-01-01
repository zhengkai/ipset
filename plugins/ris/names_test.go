package ris

import (
	"maps"
	"testing"
)

func TestNames(t *testing.T) {
	names, err := Names([]byte("7 AS-SEVEN Société Test, FR\n4134 CHINANET-BACKBONE - No.31,Jin-rong Street, CN\n13335 CLOUDFLARENET - Cloudflare, Inc., US\n15169 GOOGLE - Google LLC, US\n24940 HETZNER-AS Hetzner Online GmbH, DE\n132203 TENCENT-NET-AP-CN - Tencent Building, Kejizhongyi Avenue, CN\n"))
	want := map[uint32]string{7: "Société Test", 4134: "China Telecom", 13335: "Cloudflare, Inc.", 15169: "Google LLC", 24940: "Hetzner Online GmbH", 132203: "Shenzhen Tencent Computer Systems Company Limited"}
	if err != nil || !maps.Equal(names, want) {
		t.Fatalf("%v: %v", names, err)
	}
	for _, bad := range []string{"", "<html>not found</html>", "1 NAME - incomplete", "1 ONE, US\n1 OTHER, US\n", "0 UNKNOWN, ZZ\n"} {
		if _, err := Names([]byte(bad)); err == nil {
			t.Fatalf("accepted invalid ASN list %q", bad)
		}
	}
}
