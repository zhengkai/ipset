package ris

import "testing"

func TestInvalidDump(t *testing.T) {
	for _, dump := range []string{
		"2906\t192.0.2.0/24\t80\n",
		"2906\t192.0.2.0/24\t80\n2906\t192.0.1.0/24\t80\n% End of dump\n",
		"2906\t192.0.2.0/24\t2\n% End of dump\n",
		"2906\t2001:db8::/48\t30\n% End of dump\n",
	} {
		if _, err := readDump([]byte(dump), true); err == nil {
			t.Errorf("accepted %q", dump)
		}
	}
}
