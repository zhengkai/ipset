// Recode the same boundaries three ways. Use the same queries for each run.
import {readFileSync} from "node:fs"
import {gzipSync} from "node:zlib"
import {openIndex} from "../web/ip.mjs"

function compare(family) {
  const source = readFileSync(`build/data/bin/ipv${family}.bin`)
  const width = source[5], full = family === 4 ? 4 : 16
  const records = []
  for (let i = 8; i < source.length; i += width + 2) {
    const key = Buffer.alloc(full)
    source.copy(key, 0, i, i + width)
    records.push({key, cc: source.toString("ascii", i + width, i + width + 2)})
  }
  let seed = 123
  const random = () => seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  const queries = Array.from({length: 50000}, (_, i) => {
    const key = records[random() % records.length].key
    return Array.from({length: full / 4}, (_, j) => i % 2 ? key.readUInt32BE(j * 4) : random())
  })
  const lookup = openIndex(source.buffer.slice(source.byteOffset, source.byteOffset + source.length), family)
  const expected = queries.map(lookup)
  function measure(label, bytes, fn) {
    if (!queries.every((q,i) => fn(q) === expected[i])) throw Error(label)
    const times = []
    let check = 0
    for (let trial = 0; trial < 5; trial++) {
      const t = performance.now()
      for (const q of queries) check += fn(q).charCodeAt(0)
      times.push((performance.now() - t) * 1000 / queries.length)
    }
    console.log(family, label, bytes.length, gzipSync(bytes).length, times.sort((a,b)=>a-b)[2].toFixed(3), check)
  }
  const rows = records.map(({key,cc}) => {
    const words = []
    for (let j = 0; j < full; j += 4) words.push(key.readUInt32BE(j))
    return [...words, cc]
  })
  measure("JSON", Buffer.from(JSON.stringify(rows)), q => {
    let l = 0, h = rows.length
    while (l < h) {
      const m = (l + h) >>> 1
      let d = 0
      for (let j = 0; j < q.length && !d; j++) d = rows[m][j] - q[j]
      if (d <= 0) l = m + 1
      else h = m
    }
    return l ? rows[l-1][q.length] : "XX"
  })
  const stride = full * 2 + 2
  const ranges = Buffer.alloc(stride * records.length)
  let n = 0
  for (const [i, {key,cc}] of records.entries()) {
    if (cc === "XX") continue
    const offset = n++ * stride
    key.copy(ranges, offset)
    const end = records[i + 1] ? Buffer.from(records[i + 1].key) : Buffer.alloc(full)
    for (let j = full - 1; j >= 0; j--) {
      if (end[j]-- !== 0) break
    }
    end.copy(ranges, offset + full)
    ranges.write(cc, offset + 2 * full)
  }
  const view = new DataView(ranges.buffer)
  function compareKey(q, offset) {
    for (let j = 0; j < full; j += 4) {
      const d = view.getUint32(offset + j) - q[j / 4]
      if (d) return d
    }
    return 0
  }
  measure("range", ranges.subarray(0, n * stride), q => {
    let l = 0, h = n
    while (l < h) {
      const mid = (l + h) >>> 1
      const start = mid * stride
      if (compareKey(q, start) > 0) h = mid
      else if (compareKey(q, start + full) < 0) l = mid + 1
      else return String.fromCharCode(ranges[start + full * 2], ranges[start + full * 2 + 1])
    }
    return "XX"
  })
  const fixed = Buffer.alloc(8 + records.length * (full + 2))
  source.copy(fixed, 0, 0, 8)
  fixed[5] = full
  records.forEach(({key,cc}, i) => {
    const offset = 8 + i * (full + 2)
    key.copy(fixed, offset)
    fixed.write(cc, offset + full)
  })
  measure("full", fixed, openIndex(fixed.buffer, family))
  measure("IPS1", source, lookup)
}
console.log("family format bytes gzip median_us checksum")
compare(4)
compare(6)
