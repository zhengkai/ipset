package main

import (
	"math/bits"
	"net/netip"
	"slices"
)

func lastIP(p netip.Prefix) netip.Addr {
	a := p.Addr()
	b := a.As16()
	for i, n := 15, a.BitLen()-p.Bits(); n > 0; i, n = i-1, n-8 {
		b[i] |= byte((uint(1) << min(n, 8)) - 1)
	}
	if a.Is4() {
		return netip.AddrFrom4([4]byte(b[12:]))
	}
	return netip.AddrFrom16(b)
}

// Split an inclusive interval into the largest aligned blocks that fit.
func (r span) prefixes(visit func(netip.Prefix)) {
	for a := r.first; a.IsValid() && !a.Less(r.first) && !r.last.Less(a); {
		b := a.As16()
		zeros := 0
		for i := 15; zeros < a.BitLen(); i-- {
			zeros += bits.TrailingZeros8(b[i])
			if b[i] != 0 {
				break
			}
		}
		p := netip.PrefixFrom(a, a.BitLen()-zeros)
		for r.last.Less(lastIP(p)) {
			p = netip.PrefixFrom(a, p.Bits()+1)
		}
		visit(p)
		a = lastIP(p).Next()
	}
}

// RIR files can overlap during transfers. Resolve only intervals where all
// active registrations agree. A conflict remains unassigned in every output.
func merge(input []span) ([]span, int) {
	type event struct {
		at    netip.Addr
		cc    string
		delta int
	}
	events := make([]event, 0, len(input)*2)
	var end netip.Addr
	for _, r := range input {
		events = append(events, event{r.first, r.cc, 1})
		if n := r.last.Next(); n.IsValid() {
			events = append(events, event{n, r.cc, -1})
		}
		if end.Less(r.last) {
			end = r.last
		}
	}
	slices.SortFunc(events, func(a, b event) int { return a.at.Compare(b.at) })
	active := map[string]int{}
	conflicts := 0
	var out []span
	for i, e := range events {
		active[e.cc] += e.delta
		if active[e.cc] == 0 {
			delete(active, e.cc)
		}
		last := end
		if i+1 < len(events) {
			if e.at == events[i+1].at {
				continue
			}
			last = events[i+1].at.Prev()
		}
		if len(active) > 1 {
			conflicts++
			continue
		}
		for cc := range active {
			if n := len(out); n > 0 && out[n-1].cc == cc && out[n-1].last.Next() == e.at {
				out[n-1].last = last
			} else {
				out = append(out, span{e.at, last, cc})
			}
		}
	}
	return out, conflicts
}
