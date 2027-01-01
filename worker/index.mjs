import ipv4 from "../build/data/ipv4.bin"
import ipv6 from "../build/data/ipv6.bin"
import {openIndex} from "../web/ip.mjs"
import {handler} from "./api.mjs"

export default {fetch: handler(openIndex(ipv4, 4), openIndex(ipv6, 6))}
