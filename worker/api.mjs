import {parseIP, region} from "../web/ip.mjs"

export function handler(v4, v6) {
  return request => {
    const url = new URL(request.url)
    const headers = {"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"}
    const error = (status, error) => Response.json({error}, {status, headers})
    if (request.method !== "GET") {
      headers.Allow = "GET"
      return error(405, "GET required")
    }
    if (url.pathname !== "/") return error(404, "Not found")
    const params = url.searchParams
    const format = params.get("format") ?? "json"
    if (!["json", "text"].includes(format)) return error(400, "Invalid format")
    const ip = params.get("ip") ?? request.headers.get("CF-Connecting-IP")
    const words = parseIP(ip)
    if (!words || params.getAll("ip").length > 1) return error(400, "Invalid IP")
    const country = words.length === 1 ? v4(words) : v6(words)
    if (format === "text") return new Response(country, {headers})
    return Response.json({ip, country, name: region(country)}, {headers})
  }
}
