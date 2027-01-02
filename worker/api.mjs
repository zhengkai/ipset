import {answer, parseIP} from "../web/ip.mjs"

const headers = {"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"}
const error = (status, error) => Response.json({error}, {status, headers})

async function batch(request, lookup) {
  const limit = 8192
  if (+request.headers.get("content-length") > limit) return error(413, "Body too large")
  let ips
  try {
    const bytes = new Uint8Array(limit)
    let length = 0
    for await (const chunk of request.body) {
      if (length + chunk.length > limit) return error(413, "Body too large")
      bytes.set(chunk, length)
      length += chunk.length
    }
    ips = JSON.parse(new TextDecoder().decode(bytes.subarray(0, length))).ips
  } catch {
    return error(400, "Invalid JSON")
  }
  if (!Array.isArray(ips) || !ips.length || ips.length > 100) return error(400, "Expected 1 to 100 IPs")
  const results = []
  for (const ip of ips) {
    const words = typeof ip === "string" && parseIP(ip)
    if (!words) return error(400, "Invalid IP")
    results.push(lookup(ip, words))
  }
  return Response.json({results}, {headers})
}

export function handler(v4, v6, providers, asn4, asn6) {
  const lookup = (ip, words) => words.length === 1
    ? answer(ip, words, v4, providers, asn4) : answer(ip, words, v6, providers, asn6)
  return request => {
    const url = new URL(request.url)
    if (url.pathname === "/web" || url.pathname === "/web/") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return Response.json({error:"Unsupported method"}, {status:405, headers:{...headers, Allow:"GET, HEAD"}})
      }
      return new Response(null, {status:302, headers:{...headers, Location:"https://zhengkai.github.io/ipset/"}})
    }
    const pathIP = url.pathname.match(/^\/ip=([^/]*)$/)
    if (url.pathname !== "/" && !pathIP) return error(404, "Not found")
    if (!pathIP && request.method === "POST") return batch(request, lookup)
    const allow = pathIP ? "GET, OPTIONS" : "GET, POST, OPTIONS"
    if (request.method === "OPTIONS") return new Response(null, {status: 204, headers: {
      ...headers, "Access-Control-Allow-Methods": allow, "Access-Control-Allow-Headers": "Content-Type"
    }})
    if (request.method !== "GET") return Response.json({error: "Unsupported method"},
      {status: 405, headers: {...headers, Allow: allow}})
    const params = url.searchParams
    if (pathIP) {
      // Share validation with ?ip=, including the duplicate-IP check.
      try {
        params.append("ip", decodeURIComponent(pathIP[1]))
      } catch {
        return error(400, "Invalid IP")
      }
    }
    const format = params.get("format") ?? "json"
    if (!["json", "text"].includes(format)) return error(400, "Invalid format")
    const ip = params.get("ip") ?? request.headers.get("CF-Connecting-IP")
    const words = parseIP(ip)
    if (!words || params.getAll("ip").length > 1) return error(400, "Invalid IP")
    if (format === "text") return new Response((words.length === 1 ? v4 : v6)(words), {headers})
    return Response.json(lookup(ip, words), {headers})
  }
}
