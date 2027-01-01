import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync, existsSync} from "node:fs"
import {openASN, openIndex, openProviders, parseIP} from "../web/ip.mjs"

const dir = process.env.IPSET_DATA ?? "build/data"
function address(ip) {
  return parseIP(ip).reduce((n, word) => n << 32n | BigInt(word), 0n)
}

for (const key of ["ipv4","ipv6","asn4","asn6","provider"]) {
  test(key + " JSON covers exactly the matched binary intervals", {skip: !existsSync(dir)}, () => {
    assert.ok(!existsSync(dir + "/" + key + ".bin"))
    const bytes = readFileSync(dir + "/bin/" + key + ".bin")
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
    const rows = JSON.parse(readFileSync(dir + "/" + key + ".json"))
    let i = 0
    function check(lookup, family, base, width, stride, count) {
      const bits = family === 4 ? 32 : 128
      const boundary = pos => BigInt("0x" + bytes.toString("hex", pos, pos + width)) << BigInt(bits - 8 * width)
      for (let j = 0, pos = base; j < count; j++, pos += stride) {
        const words = Array(bits / 32).fill(0)
        for (let k = 0; k < width; k += 4) words[k / 4] = bytes.readUInt32BE(pos + k)
        const expected = lookup(words)
        if (expected === null || expected === "XX") continue
        const {start, end, ...fields} = rows[i++]
        const next = j + 1 < count ? boundary(pos + stride) : 1n << BigInt(bits)
        assert.equal(start.includes(":"), family === 6)
        assert.equal(end.includes(":"), family === 6)
        assert.equal(address(start), boundary(pos))
        assert.equal(address(end), next - 1n)
        assert.deepEqual(fields, typeof expected === "string" ? {country:expected} : expected)
      }
    }
    if (key === "provider") {
      const lookup = openProviders(buffer)
      const v4 = bytes.readUInt32BE(4)
      check(lookup, 4, 12, 4, 6, v4)
      check(lookup, 6, 12 + 6 * v4, 16, 18, bytes.readUInt32BE(8))
    } else {
      const family = Number(key.at(-1)), width = bytes[5]
      if (key.startsWith("asn")) {
        check(openASN(buffer, family), family, 12, width, width + 4, bytes.readUInt32BE(8))
      } else {
        check(openIndex(buffer, family), family, 8, width, width + 2, (bytes.length - 8) / (width + 2))
      }
    }
    assert.equal(i, rows.length)
  })
}
