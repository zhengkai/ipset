package ris

import (
	"bufio"
	"bytes"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

var street = regexp.MustCompile(`(?i)^(no\.?\s*[0-9]|[0-9]+[, ]+.*\b(street|road|avenue|rd|lane|district)\b)|\b(road|street) no\.[0-9]|\bbuilding, .*avenue|province, p\.r\.china|,[0-9]{6}$`)

// Names reads RIPE NCC's "number AS-NAME [-] description, CC" records.
// Split the country from the right so embedded commas stay in organization names.
func Names(data []byte) (map[uint32]string, error) {
	names := map[uint32]string{}
	scanner := bufio.NewScanner(bytes.NewReader(data))
	var previous uint32
	for scanner.Scan() {
		line := scanner.Text()
		first, rest, ok := strings.Cut(line, " ")
		n, err := strconv.ParseUint(first, 10, 32)
		asn := uint32(n)
		end := strings.LastIndex(rest, ", ")
		if !ok || err != nil || asn <= previous || end < 1 || len(rest)-end != 4 || !utf8.ValidString(rest) {
			return nil, fmt.Errorf("invalid asn.txt row %q", line)
		}
		previous = asn
		label, description, _ := strings.Cut(strings.TrimSpace(rest[:end]), " ")
		name := strings.TrimSpace(strings.TrimPrefix(description, "- "))
		if name == "" {
			name = label
		}
		if asn == 132203 && label == "TENCENT-NET-AP-CN" {
			// APNIC RDAP entity ORG-STCS1-AP, rather than its street address.
			name = "Shenzhen Tencent Computer Systems Company Limited"
		}
		if name == "-" || street.MatchString(name) ||
			(networks[asn] == "china-telecom" && !strings.Contains(name, " ")) {
			name = ""
			// Some APNIC descriptions (notably AS4134) contain a postal address.
			// Fall back only to the existing, independently verified network list.
			for _, net := range chinaNetworks {
				if net.id == networks[asn] {
					name = net.asnFallback
					break
				}
			}
		}
		names[asn] = name
	}
	if err := scanner.Err(); err != nil {
		return nil, err
	}
	if len(names) == 0 {
		return nil, fmt.Errorf("empty asn.txt")
	}
	return names, nil
}
