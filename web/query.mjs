import {answer, openASN, openIndex, openProviders, parseIP} from "./ip.mjs"

const ready = new Map(), pending = new Map()

function index(key, open, family) {
  if (ready.has(key)) return ready.get(key)
  if (!pending.has(key)) {
    const path = "./" + key + ".bin"
    const task = fetch(path, {signal: AbortSignal.timeout?.(30000)})
      .then(response => {
        if (!response.ok) throw new Error(path)
        return response.arrayBuffer()
      })
      .then(buffer => {
        const reader = open(buffer, family)
        ready.set(key, reader)
        return reader
      })
      .finally(() => pending.delete(key))
    pending.set(key, task)
  }
  return pending.get(key)
}

async function request(url, signal, body) {
  const options = {signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store"}
  if (body) {
    options.method = "POST"
    options.body = JSON.stringify(body)
  }
  const response = await fetch(url, options)
  if (!response.ok) throw new Error("Worker unavailable")
  return response.json()
}

export function validResult(row) {
  return row && /^[A-Z]{2}$/.test(row.country) && !("name" in row) &&
    (!row.provider || row[row.provider])
}

export async function visitor(endpoint, signal) {
  const row = await request(new URL(endpoint), signal)
  if (!validResult(row) || typeof row.ip !== "string" || !parseIP(row.ip)) throw new Error("Invalid visitor IP")
  return row
}

async function remote(endpoint, addresses, signal) {
  const results = []
  // A local win cancels this request and stops any remaining batches.
  for (let i = 0; i < addresses.length; i += 100) {
    signal.throwIfAborted()
    const ips = addresses.slice(i, i + 100)
    const url = new URL(endpoint)
    if (ips.length === 1) url.searchParams.set("ip", ips[0])
    const data = await request(url, signal, ips.length === 1 ? null : {ips})
    const rows = ips.length === 1 ? [data] : data.results
    if (!Array.isArray(rows) || rows.length !== ips.length || rows.some((r, j) =>
      !validResult(r) || r.ip !== ips[j])) throw new Error("Invalid Worker result")
    results.push(...rows)
  }
  return results
}

async function familyResults(family, entries, endpoint, signal) {
  const countryKey = "ipv" + family, asnKey = "asn" + family
  const warm = ready.has(countryKey) && ready.has("provider") && ready.has(asnKey)
  const local = Promise.all([index(countryKey, openIndex, family), index("provider", openProviders),
    index(asnKey, openASN, family)]).then(([country, providers, origins]) =>
    entries.map(([ip, words]) => answer(ip, words, country, providers, origins)))
  if (warm || !endpoint || !AbortSignal.any) return local
  const controller = new AbortController()
  try {
    const cancel = AbortSignal.any([signal, controller.signal, AbortSignal.timeout(8000)])
    return await Promise.any([local, remote(endpoint, entries.map(([ip]) => ip), cancel)])
  } finally {
    controller.abort()
  }
}

export async function query(addresses, endpoint, signal) {
  const groups = new Map()
  for (const ip of new Set(addresses)) {
    const words = parseIP(ip)
    if (!words) continue
    const family = words.length === 1 ? 4 : 6
    if (!groups.has(family)) groups.set(family, [])
    groups.get(family).push([ip, words])
  }
  const answers = new Map()
  await Promise.all([...groups].map(async ([family, entries]) => {
    const rows = await familyResults(family, entries, endpoint, signal)
    for (const row of rows) answers.set(row.ip, row)
  }))
  return addresses.map(ip => answers.get(ip))
}
