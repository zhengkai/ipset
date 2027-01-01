// Run the page against the synthetic RIR snapshot from check.sh without a network.
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const html = readFileSync("web/index.html", "utf8")
const elements = new Map()
function element() {
  return {
    value: "", children: [],
    focus() {},
    setAttribute(key, value) { this[key] = value },
    replaceChildren() { this.children = [] },
    insertRow() { const row = element(); this.children.push(row); return row },
    insertCell() { return this.insertRow() },
  }
}
function get(key) {
  assert.ok(html.includes(key.startsWith("#") ? `id="${key.slice(1)}"` : "<" + key), key)
  if (!elements.has(key)) elements.set(key, element())
  return elements.get(key)
}
globalThis.document = {querySelector: get, querySelectorAll: () => []}
const files = [], requests = []
const read = path => readFileSync(process.argv[2] + "/" + path)
const buffer = path => Uint8Array.from(read(path)).buffer
const {openIndex, openProviders} = await import("../web/ip.mjs")
const {handler} = await import("../worker/api.mjs")
const worker = handler(openIndex(buffer("ipv4.bin"),4), openIndex(buffer("ipv6.bin"),6),
  openProviders(buffer("provider.bin")))
const endpoint = html.match(/data-worker="([^"]+)"/)[1]
assert.equal(endpoint, "https://ipset.9farm.com/")
get("form").dataset = {worker:endpoint}
let release
const slow = new Promise(resolve => { release = resolve })
let delay = slow, offline = false
globalThis.fetch = async (path, options) => {
  if (String(path).startsWith(endpoint)) {
    requests.push(new Request(path, options))
    if (offline) throw new Error("offline")
    return worker(requests.at(-1).clone())
  }
  assert.match(path, /^\.\/(manifest\.json|ipv[46]\.bin|provider\.bin)$/)
  files.push(path)
  if (path.endsWith(".bin")) await delay
  return new Response(read(path))
}
await import("../web/app.mjs")
assert.deepEqual(files, ["./manifest.json"])
const submit = () => get("form").onsubmit({preventDefault() {}})
const rows = () => get("tbody").children.map(row => row.children.map(c => c.textContent))
get("#ip").value = "bad"
await submit()
assert.equal(requests.length, 0)
assert.deepEqual(files, ["./manifest.json"])
get("#ip").value = "10.0.1.3"
await submit()
assert.deepEqual(rows(), [["10.0.1.3","China","CN","AWS · us-east-1 · AMAZON, EC2"]])
assert.equal(requests[0].url, endpoint + "?ip=10.0.1.3")
assert.deepEqual(files, ["./manifest.json", "./ipv4.bin", "./provider.bin"])
get("#batch").onclick()
get("textarea").value = "10.0.1.4 10.0.1.12 10.0.1.16 10.0.1.4 invalid"
await submit()
assert.deepEqual(await requests[1].json(), {ips:["10.0.1.4","10.0.1.12","10.0.1.16"]})
assert.deepEqual(rows().map(r => r[3]), ["AWS · us-east-1 · AMAZON","Google","Cloudflare · 10.0.1.16/28","AWS · us-east-1 · AMAZON",""])
get("#local-only").checked = true
const waiting = submit()
assert.equal(requests.length, 2)
release()
await waiting
assert.equal(requests.length, 2)
get("#local-only").checked = false
offline = true
get("textarea").value = "10.0.1.4\n2001:db8:1::1，127.0.0.1 invalid"
await submit()
assert.equal(requests[2].url, endpoint + "?ip=2001%3Adb8%3A1%3A%3A1")
assert.deepEqual(rows().map(r=>r[2]), ["CN","US","XX","—"])
assert.equal(rows()[1][3], "Google Cloud · asia-southeast1")
assert.match(get("#summary").textContent, /已识别 2 · 未知 1 · 格式错误 1/)
await submit()
assert.equal(requests.length, 3)
assert.deepEqual(files, ["./manifest.json", "./ipv4.bin", "./provider.bin", "./ipv6.bin"])
get("#clear").onclick()
assert.equal(get("textarea").value, "")
assert.equal(get("#result").hidden, true)

// Fresh tab, large cold batch and a provider boundary at the last IPv6 bit.
const {query} = await import("../web/query.mjs?fresh")
const signal = new AbortController().signal
delay = new Promise(resolve => { release = resolve })
offline = false
const many = Array.from({length:201}, (_, i) => "10.0.1." + i)
const cold = await query(many, endpoint, signal)
assert.deepEqual(requests.slice(3).map(r => r.method), ["POST","POST","GET"])
assert.deepEqual(cold[3], {ip:"10.0.1.3",country:"CN",provider:"aws",aws:{region:"us-east-1",services:["AMAZON","EC2"]}})
assert.deepEqual(cold[32], {ip:"10.0.1.32",country:"XX"})
release()
assert.deepEqual(await query(many, null, signal), cold)
const addresses = ["2001:db8:1::", "2001:db8:1::1","2001:db8:1::2"]
const network = globalThis.fetch
let canceled = false
globalThis.fetch = (path, options) => path instanceof URL ? new Promise((resolve,reject) => {
  options.signal.addEventListener("abort", () => { canceled = true; reject(new Error("aborted")) })
}) : network(path,options)
const local = await query(addresses, endpoint, signal)
assert.deepEqual(local.map(r => r.google.cloud), [false,true,false])
assert.equal(canceled, true)
const expanded = ["192.0.2.1","192.0.2.33","192.0.2.129","198.51.100.1","198.51.100.64",
  "198.51.100.128","198.51.100.192","198.51.100.224","2001:db8:3::","2001:db8:3::1"]
const results = await query(expanded, null, signal)
const batch = await worker(new Request(endpoint,{method:"POST",body:JSON.stringify({ips:expanded})}))
assert.deepEqual((await batch.json()).results,results)
assert.deepEqual(results[0], {ip:"192.0.2.1",country:"XX",provider:"microsoft",
  microsoft:{region:"eastus",services:["AzureCloud"]},openai:{services:["GPTBot","OAI-SearchBot"]}})
assert.deepEqual(results[1].microsoft.services, ["AzureCloud","AzureFrontDoor.Backend"])
assert.equal(results[2].provider, "openai")
assert.deepEqual(results.slice(3).map(r=>r.provider),
  ["netflix",undefined,"alibaba","tencent",undefined,"tencent",undefined])
assert.deepEqual(results[3].netflix,{asn:2906,source:"RIPE RIS"})
assert.deepEqual(results[5].alibaba.asns,[37963,45102])
get("#batch").onclick()
get("textarea").value = expanded.join(" ")
await submit()
assert.match(rows()[0][3], /Microsoft Azure .* OpenAI .* GPTBot, OAI-SearchBot/)
assert.match(rows()[5][3], /Alibaba .* AS37963, AS45102 .* RIPE RIS/)
console.log("Pages cold/warm, offline, local-only, cancellation and batch tests passed")
