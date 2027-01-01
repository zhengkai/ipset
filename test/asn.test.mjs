import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync, existsSync} from "node:fs"
import {openASN} from "../web/ip.mjs"

const dir = process.env.IPSET_DATA ?? "build/data"
for (const family of [4,6]) {
  const file = dir + "/bin/asn" + family + ".bin"
  test("IPv" + family + " ASN boundaries and dictionary", {skip: !existsSync(dir)}, () => {
    const bytes = readFileSync(file)
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
    const lookup = openASN(buffer, family)
    assert.throws(() => openASN(buffer, family === 4 ? 6 : 4))
    const width = family === 4 ? 4 : 16
    const count = bytes.readUInt32BE(8)
    const dictionary = 12 + count * (width + 4)
    const offsets = new Set([0])
    const decoder = new TextDecoder("utf-8", {fatal:true})
    let cursor = dictionary + 1
    while (cursor < bytes.length) {
      offsets.add(cursor - dictionary)
      const size = bytes.readUInt16BE(cursor)
      assert.ok(size > 0)
      cursor += 2
      let previous = 0
      for (let i = 0; i < size; i++) {
        const asn = bytes.readUInt32BE(cursor)
        assert.ok(asn > previous)
        previous = asn
        const length = bytes.readUInt16BE(cursor + 4)
        cursor += 6
        decoder.decode(bytes.subarray(cursor, cursor + length))
        cursor += length
      }
    }
    assert.equal(cursor, bytes.length)
    for (let pos = 12; pos < dictionary; pos += width + 4) {
      if (pos > 12) {
        const prev = pos - width - 4
        assert.ok(bytes.compare(bytes, pos, pos + width, prev, prev + width) < 0)
      }
      const offset = bytes.readUInt32BE(pos + width)
      assert.ok(offsets.has(offset))
      const words = []
      for (let i = 0; i < width; i += 4) words.push(bytes.readUInt32BE(pos + i))
      const result = lookup(words)
      if (!offset) assert.equal(result, null)
      else assert.equal((result.asn ?? result.asns[0]).number, bytes.readUInt32BE(dictionary + offset + 2))
    }
  })
}
