import {answer, openIndex, openProviders, parseIP} from "./ip.mjs"

const ready = new Map(), pending = new Map()

function index(key) {
  if (ready.has(key)) return ready.get(key)
  if (!pending.has(key)) {
    const path = key === "provider" ? "./provider.bin" : "./ipv" + key + ".bin"
    const task = fetch(path, {signal: AbortSignal.timeout?.(30000)})
      .then(response => {
        if (!response.ok) throw new Error(path)
        return response.arrayBuffer()
      })
      .then(buffer => {
        const reader = key === "provider" ? openProviders(buffer) : openIndex(buffer, key)
        ready.set(key, reader)
        return reader
      })
      .finally(() => pending.delete(key))
    pending.set(key, task)
  }
  return pending.get(key)
}

async function remote(endpoint, addresses, signal) {
  const results = []
  // A local win cancels this request and stops any remaining batches.
  for (let i = 0; i < addresses.length; i += 100) {
    signal.throwIfAborted()
    const ips = addresses.slice(i, i + 100)
    const url = new URL(endpoint)
    const options = {signal, credentials: "omit", referrerPolicy: "no-referrer"}
    if (ips.length === 1) url.searchParams.set("ip", ips[0])
    else {
      options.method = "POST"
      options.body = JSON.stringify({ips})
    }
    const response = await fetch(url, options)
    if (!response.ok) throw new Error("Worker unavailable")
    const data = await response.json()
    const rows = ips.length === 1 ? [data] : data.results
    if (!Array.isArray(rows) || rows.length !== ips.length || rows.some((r, j) =>
      r.ip !== ips[j] || !/^[A-Z]{2}$/.test(r.country) || "name" in r ||
      (r.provider && !r[r.provider]))) throw new Error("Invalid Worker result")
    results.push(...rows)
  }
  return results
}

async function familyResults(family, entries, endpoint, signal) {
  const warm = ready.has(family) && ready.has("provider")
  const local = Promise.all([index(family), index("provider")]).then(([country, providers]) =>
    entries.map(([ip, words]) => answer(ip, words, country, providers)))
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
