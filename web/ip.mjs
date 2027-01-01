// Addresses are one or four unsigned 32-bit words in network order.
function ipv4(text) {
  const parts = text.split(".")
  if (parts.length !== 4) return null
  let value = 0
  for (const part of parts) {
    if (!/^(0|[1-9][0-9]{0,2})$/.test(part) || +part > 255) return null
    value = value * 256 + +part
  }
  return value
}

export function parseIP(text) {
  if (!text || text.length > 45) return null
  if (!text.includes(":")) {
    const word = ipv4(text)
    return word === null ? null : [word]
  }
  if (text.includes(".")) {
    const i = text.lastIndexOf(":") + 1
    const tail = ipv4(text.slice(i))
    if (tail === null) return null
    text = text.slice(0, i) + (tail >>> 16).toString(16) + ":" + (tail & 65535).toString(16)
  }
  const sides = text.split("::")
  if (sides.length > 2) return null
  const left = sides[0] ? sides[0].split(":") : []
  const right = sides[1] ? sides[1].split(":") : []
  const missing = 8 - left.length - right.length
  if (sides.length === 1 ? missing !== 0 : missing < 1) return null
  const parts = left.concat(Array(missing).fill("0"), right)
  if (!parts.every(part => /^[0-9a-f]{1,4}$/i.test(part))) return null
  const words = []
  for (let i = 0; i < 8; i += 2) {
    words.push(parseInt(parts[i], 16) * 65536 + parseInt(parts[i + 1], 16))
  }
  if (words[0] === 0 && words[1] === 0 && words[2] === 65535) return [words[3]]
  return words
}

// The last boundary at or below the address owns the following interval.
function find(data, base, count, width, words) {
  let lo = 0, hi = count
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    const offset = base + mid * (width + 2)
    let diff = 0
    for (let i = 0; i < width && diff === 0; i += 4) {
      diff = data.getUint32(offset + i) - words[i / 4]
    }
    if (diff <= 0) lo = mid + 1
    else hi = mid
  }
  return lo === 0 ? -1 : base + lo * (width + 2) - 2
}

export function openIndex(buffer, family) {
  const data = new DataView(buffer)
  const width = data.getUint8(5)
  const count = (data.byteLength - 8) / (width + 2)
  if (data.getUint32(0) !== 0x49505331 || data.getUint8(4) !== family ||
      !(family === 4 ? width === 4 : width === 8 || width === 16) ||
      count < 1 || !Number.isInteger(count)) throw new Error("Invalid IPSet index")
  return words => {
    const pos = find(data, 8, count, width, words)
    return pos < 0 ? "XX" : String.fromCharCode(data.getUint8(pos), data.getUint8(pos + 1))
  }
}

export function openProviders(buffer) {
  const data = new DataView(buffer)
  const n4 = data.getUint32(4), n6 = data.getUint32(8)
  const v6 = 12 + n4 * 6
  const offset = v6 + n6 * 18
  if (data.getUint32(0) !== 0x49505031 || offset >= data.byteLength) throw new Error("Invalid IPP1 index")
  const records = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, offset)))
  if (!Array.isArray(records) || records[0] !== null) throw new Error("Invalid provider dictionary")
  return words => {
    const pos = words.length === 1 ? find(data, 12, n4, 4, words) : find(data, v6, n6, 16, words)
    const id = pos < 0 ? 0 : data.getUint16(pos)
    if (id >= records.length) throw new Error("Invalid provider ID")
    return records[id]
  }
}

export function answer(ip, words, country, providers) {
  const row = {ip, country: country(words)}
  const match = providers(words)
  if (match) {
    if (match.provider) row.provider = match.provider
    Object.assign(row, match)
  }
  return row
}
