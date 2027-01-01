import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync, existsSync} from "node:fs"
import {parseIP} from "../web/ip.mjs"

const dir = process.env.IPSET_DATA ?? "build/data"

// Compare entire half-open intervals, so that an extra address, a gap or a
// missing secondary service in a download cannot pass an endpoint check.
function add(ranges, first, end) {
  const last = ranges.at(-1)
  if (last) {
    assert.ok(last[1] <= first, "overlapping or unsorted prefixes")
    if (last[1] === first) {
      last[1] = end
      return
    }
  }
  ranges.push([first, end])
}

test("provider TXT downloads cover the same addresses as IPP1", {skip: !existsSync(dir)}, () => {
  const {providers, legacy} = JSON.parse(readFileSync(dir + "/manifest.json"))
  if (legacy) return
  const data = readFileSync(dir + "/bin/provider.bin")
  const n4 = data.readUInt32BE(4), n6 = data.readUInt32BE(8)
  const records = JSON.parse(data.subarray(12 + 6*n4 + 18*n6))
  const lists = {}
  let offset = 12
  for (const [family, count, width] of [[4,n4,4], [6,n6,16]]) {
    const key = pos => BigInt("0x" + data.toString("hex", pos, pos + width))
    for (let i = 0; i < count; i++, offset += width + 2) {
      const row = records[data.readUInt16BE(offset + width)]
      if (row === null) continue
      const end = i+1 < count ? key(offset + width + 2) : 1n << BigInt(8 * width)
      for (const field of Object.keys(row)) {
        if (field === "provider") continue
        const name = field === "isp" ? row.isp.id : field
        lists[name] ??= {4:[],6:[]}
        add(lists[name][family], key(offset), end)
      }
    }
  }
  assert.deepEqual(Object.keys(lists).sort(), Object.keys(providers.lists).sort())
  for (const [name, expected] of Object.entries(lists)) {
    const found = {4:[],6:[]}, counts = {ipv4:0,ipv6:0}
    const lines = readFileSync(dir + "/providers/" + name + ".txt", "utf8").trimEnd().split("\n")
    for (const line of lines) {
      const [ip, bits] = line.split("/")
      const words = parseIP(ip)
      const family = words.length === 1 ? 4 : 6
      if (family === 4) assert.equal(counts.ipv6, 0)
      counts["ipv" + family]++
      const first = words.reduce((n, word) => (n << 32n) + BigInt(word), 0n)
      const size = 1n << BigInt(words.length * 32 - bits)
      assert.equal(first % size, 0n, line)
      add(found[family], first, first + size)
    }
    assert.deepEqual(found, expected, name)
    assert.deepEqual(counts, providers.lists[name])
  }
})
