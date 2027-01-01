import ipv4 from "../build/data/ipv4.bin"
import ipv6 from "../build/data/ipv6.bin"
import providers from "../build/data/provider.bin"
import asn4 from "../build/data/asn4.bin"
import asn6 from "../build/data/asn6.bin"
import {openASN, openIndex, openProviders} from "../web/ip.mjs"
import {handler} from "./api.mjs"

export default {fetch: handler(openIndex(ipv4, 4), openIndex(ipv6, 6), openProviders(providers),
  openASN(asn4, 4), openASN(asn6, 6))}
