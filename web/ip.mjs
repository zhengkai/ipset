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

export function openIndex(buffer, family) {
  const data = new DataView(buffer)
  const width = data.getUint8(5)
  const size = width + 2
  const count = (data.byteLength - 8) / size
  if (data.getUint32(0) !== 0x49505331 || data.getUint8(4) !== family ||
      !(family === 4 ? width === 4 : width === 8 || width === 16) ||
      count < 1 || !Number.isInteger(count)) throw new Error("Invalid IPSet index")
  return words => {
    let lo = 0, hi = count
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      const offset = 8 + mid * size
      let diff = 0
      for (let i = 0; i < width && diff === 0; i += 4) {
        diff = data.getUint32(offset + i) - words[i / 4]
      }
      if (diff <= 0) lo = mid + 1
      else hi = mid
    }
    if (lo === 0) return "XX"
    const end = 8 + lo * size
    return String.fromCharCode(data.getUint8(end - 2), data.getUint8(end - 1))
  }
}

const names = new Intl.DisplayNames(["zh-CN"], {type: "region"})
export function region(code) {
  return code === "XX" ? "未知" : names.of(code)
}
