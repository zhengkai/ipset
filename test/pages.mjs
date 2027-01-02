// Run the page against the synthetic RIR snapshot from check.sh without a network.
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const html = readFileSync("web/index.html", "utf8")
const elements = new Map()
function element() {
  return Object.assign(new EventTarget(), {
    value: "", children: [],
    focus() {},
    querySelector(selector) { return this[selector] ??= element() },
    setAttribute(key, value) { this[key] = value },
    replaceChildren(...children) {
      this.children = children
      this.textContent = children.map(child => child.textContent ?? child).join("")
    },
    insertRow() { const row = element(); this.children.push(row); return row },
    insertCell() { return this.insertRow() },
  })
}
function get(key) {
  assert.ok(html.includes(key.startsWith("#") ? `id="${key.slice(1)}"` : "<" + key), key)
  if (!elements.has(key)) elements.set(key, element())
  return elements.get(key)
}
globalThis.document = {querySelector: get, querySelectorAll: () => [], createElement: element}
const storage = new Map()
const saved = () => storage.get("ipset.lastQuery.v1")
Object.defineProperty(globalThis, "localStorage", {configurable:true, value:{
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key)
}})
let copied
Object.defineProperty(navigator, "clipboard", {value:{writeText: async text => { copied = text }}})
const files = [], requests = [], visitors = []
const read = path => readFileSync(process.argv[2] + (path.endsWith(".bin") ? "/bin/" : "/") + path)
const buffer = path => Uint8Array.from(read(path)).buffer
const {openIndex, openProviders, openASN} = await import("../web/ip.mjs")
const {handler} = await import("../worker/api.mjs")
const worker = handler(openIndex(buffer("ipv4.bin"),4), openIndex(buffer("ipv6.bin"),6),
  openProviders(buffer("provider.bin")), openASN(buffer("asn4.bin"),4), openASN(buffer("asn6.bin"),6))
const endpoint = html.match(/data-worker="([^"]+)"/)[1]
const lookup = ip => worker(new Request(endpoint + "?ip=" + encodeURIComponent(ip))).json()
const google = {number:15169, name:"Google LLC"}
for (const ip of ["8.8.8.0","8.8.8.8","8.8.8.32","8.8.8.79","8.8.8.255","::ffff:8.8.8.8","2001:4860:4860::8888"]) {
  assert.deepEqual((await lookup(ip)).asn, google)
}
for (const ip of ["8.8.7.255","8.8.8.16","8.8.8.28","8.8.8.48","8.8.8.78","8.8.9.0","::1"]) {
  assert.equal((await lookup(ip)).asn, undefined)
}
assert.deepEqual((await lookup("8.8.8.24")).asn, {number:64500,name:"Example Network"})
assert.deepEqual((await lookup("8.8.8.77")).asn, {number:64496,name:null})
const visitor = worker(new Request(endpoint, {headers:{"CF-Connecting-IP":"1.1.1.1"}}))
assert.deepEqual((await visitor.json()).asn, {number:13335,name:"Cloudflare, Inc."})
assert.equal(endpoint, "https://ipset.9farm.com/")
get("form").dataset = {worker:endpoint}
let release
const slow = new Promise(resolve => { release = resolve })
let delay = slow, offline = false
globalThis.fetch = async (path, options) => {
  if (String(path) === endpoint && !options.body) {
    visitors.push(new Request(path, options))
    return worker(new Request(path, {headers:{"CF-Connecting-IP":"10.0.1.3"}}))
  }
  if (String(path).startsWith(endpoint)) {
    requests.push(new Request(path, options))
    if (offline) throw new Error("offline")
    return worker(requests.at(-1).clone())
  }
  assert.match(path, /^\.\/(manifest\.json|(?:ipv|asn)[46]\.bin|provider\.bin)$/)
  files.push(path)
  if (path.endsWith(".bin")) await delay
  return new Response(read(path))
}
await import("../web/app.mjs")
await new Promise(resolve => setImmediate(resolve))
assert.equal(visitors.length, 1)
assert.equal(visitors[0].credentials, "omit")
assert.equal(visitors[0].referrerPolicy, "no-referrer")
assert.equal(get("#ip").value, "10.0.1.3")
assert.equal(get("#visitor-ip").textContent, "10.0.1.3")
assert.equal(get("#visitor-ip").hidden, false)
assert.equal(get("#lookup").disabled, false)
assert.equal(JSON.parse(get("#json").textContent).provider, "aws")
assert.equal(get("#result-title").textContent, "我的公网 IP")
assert.equal(storage.size, 0)
get("#clear").onclick()
assert.equal(get("#lookup").disabled, true)
assert.deepEqual(files, ["./manifest.json"])
const submit = () => get("form").onsubmit({preventDefault() {}})
const rows = () => get("tbody").children.map(row => row.children.map(c => c.textContent))
get("#ip").value = "bad"
await submit()
assert.equal(get("#api-preview").hidden, true)
assert.equal(requests.length, 0)
assert.deepEqual(files, ["./manifest.json"])
get("#ip").value = "10.0.1.3"
await submit()
assert.deepEqual(rows(), [["10.0.1.3","China","CN","AWS · us-east-1 · AMAZON, EC2"]])
assert.equal(requests[0].url, endpoint + "?ip=10.0.1.3")
assert.equal(get("#curl").textContent, "curl -sS https://ipset.9farm.com/ip=10.0.1.3")
assert.deepEqual(JSON.parse(get("#json").textContent), await worker(new Request(requests[0].url)).json())
await get("#copy-curl").onclick()
assert.equal(copied, get("#curl").textContent)
assert.equal(get("#copy-curl").use.href, "./icons.svg#check")
assert.equal(get("#copy-curl").span.textContent, "已复制")
await get("#copy-json").onclick()
assert.equal(copied, get("#json").textContent)
assert.deepEqual(files, ["./manifest.json", "./ipv4.bin", "./provider.bin", "./asn4.bin"])
get("#batch").onclick()
get("textarea").value = "10.0.1.4 10.0.1.12 10.0.1.16 10.0.1.4 invalid"
await submit()
assert.deepEqual(await requests[1].json(), {ips:["10.0.1.4","10.0.1.12","10.0.1.16"]})
assert.equal(get("#copy-curl").use.href, "./icons.svg#copy")
const body = get("#curl").textContent.split(" -d '")[1].slice(0,-1)
assert.deepEqual(JSON.parse(body), {ips:["10.0.1.4","10.0.1.12","10.0.1.16","10.0.1.4"]})
assert.deepEqual(JSON.parse(get("#json").textContent),
  await (await worker(new Request(endpoint, {method:"POST", body}))).json())
assert.match(get("#api-note").textContent, /已跳过/)
assert.deepEqual(rows().map(r => r[3]), ["AWS · us-east-1 · AMAZON","Google","Cloudflare · 10.0.1.16/28","AWS · us-east-1 · AMAZON",""])
offline = true
const previous = get("#json").textContent
get("textarea").value = "10.0.1.12"
get("form").oninput()
assert.equal(get("#result").hidden, false)
assert.equal(get("#json").textContent, previous)
const superseded = submit()
get("textarea").value = "10.0.1.4"
const waiting = submit()
assert.equal(get("#result").inert, true)
assert.equal(get("#result")["aria-busy"], "true")
assert.equal(get("#json").textContent, previous)
assert.equal(requests.length, 4)
release()
await Promise.all([superseded, waiting])
assert.equal(get("#result").inert, false)
assert.equal(get("#message").textContent, "")
assert.deepEqual(rows().map(r => r[0]), ["10.0.1.4"])
const successful = saved()
assert.equal(JSON.parse(successful).text, "10.0.1.4")
assert.equal(requests.length, 4)
const fetchFiles = globalThis.fetch
globalThis.fetch = async () => { throw new Error("offline") }
get("textarea").value = "2001:db8:1::1"
await submit()
assert.equal(get("#result").inert, false)
assert.match(get("#message").textContent, /查询失败/)
assert.equal(saved(), successful)
assert.equal(get("#result-title").textContent, "上次结果")
assert.deepEqual(rows().map(r => r[0]), ["10.0.1.4"])
globalThis.fetch = fetchFiles
get("textarea").value = "bad, invalid"
await submit()
assert.equal(saved(), successful)
get("textarea").value = "10.0.1.4\n2001:db8:1::1，127.0.0.1 invalid"
await submit()
assert.equal(requests[4].url, endpoint + "?ip=2001%3Adb8%3A1%3A%3A1")
assert.deepEqual(rows().map(r=>r[2]), ["CN","US","XX","—"])
assert.equal(rows()[1][3], "Google Cloud · asia-southeast1")
assert.match(get("#summary").textContent, /已识别 2 · 未知 1 · 格式错误 1/)
await submit()
assert.equal(requests.length, 5)
assert.deepEqual(files, ["./manifest.json", "./ipv4.bin", "./provider.bin", "./asn4.bin", "./ipv6.bin", "./asn6.bin"])
get("#clear").onclick()
assert.equal(get("textarea").value, "")
assert.equal(get("#result").hidden, true)
assert.equal(get("#curl").textContent, "")
assert.equal(get("#json").textContent, "")
assert.equal(get("#copy-json").onclick, null)
assert.equal(storage.size, 0)

// The CN registration spans only .32 through .191 inside a larger BGP route.
const ips = [31,32,33,48,64,96,128,144,160,168,176,180,191,192].map(i => "203.0.113." + i)
ips.push("2001:db8:4::1", "2001:db8:10::1", "2001:db8:10:1::1")
get("textarea").value = ips.join(" ")
await submit()
const networks = JSON.parse(get("#json").textContent).results
assert.deepEqual(networks.map(row => row.isp?.id), [
  undefined,"china-telecom","china-telecom","china-unicom","china-mobile","cernet","cstnet",
  "china-tietong","chinabtn",undefined,undefined,undefined,"china-telecom",undefined,
  undefined,"cernet","cernet"
])
assert.equal(networks[1].provider, "google")
assert.deepEqual(networks.slice(2,9).map(row => row.isp.name), [
  "电信","联通","移动","教育网","科技网","铁通","广电网"
])
assert.deepEqual(networks[2], {ip:ips[2],country:"CN",
  asn:{number:4134, name:"China Telecom"},
  isp:{id:"china-telecom", name:"电信"}})
assert.deepEqual(networks[3].isp, {id:"china-unicom", name:"联通"})
assert.deepEqual(networks[3].asns, [
  {number:4837, name:"CHINA UNICOM China169 Backbone"},
  {number:9929, name:"CHINA UNICOM Industrial Internet Backbone"}
])
assert.equal(networks[11].asn, undefined)
assert.equal(networks[13].asn.number, 4134)
assert.equal(networks.at(-3).country, "US")
assert.equal(networks.at(-2).asn.number, 23910)
assert.equal(networks.at(-1).asn.number, 45576)
const ispResponse = await worker(new Request(endpoint, {method:"POST",body:JSON.stringify({ips})}))
assert.deepEqual(networks, (await ispResponse.json()).results)
await get("#copy").onclick()
assert.equal(get("#copy").use.href, "./icons.svg#check")
assert.match(copied, /联通 · AS4837, AS9929/)
assert.doesNotMatch(copied, /RIPE RIS/)

const legacy = JSON.parse(saved())
legacy.answers[1].isp.source = "RIPE RIS"
legacy.answers[2].isp.asn = 4134
legacy.answers[3].isp.asns = [4837,9929]
storage.set("ipset.lastQuery.v1", JSON.stringify(legacy))
await import("../web/app.mjs?legacy-isp")
await new Promise(resolve => setImmediate(resolve))
assert.equal(visitors.length, 2)
assert.equal(visitors[1].url, endpoint)
assert.equal(visitors[1].method, "GET")
assert.equal(get("#result-title").textContent, "上次结果")
assert.deepEqual(JSON.parse(get("#json").textContent).results, networks)
assert.equal(rows()[2][3], "电信 · AS4134")
assert.equal(rows()[3][3], "联通 · AS4837, AS9929")

// Fresh tab, large cold batch and a provider boundary at the last IPv6 bit.
const {query} = await import("../web/query.mjs?fresh")
const signal = new AbortController().signal
delay = new Promise(resolve => { release = resolve })
offline = false
const many = Array.from({length:201}, (_, i) => "10.0.1." + i)
const cold = await query(many, endpoint, signal)
assert.deepEqual(requests.slice(5).map(r => r.method), ["POST","POST","GET"])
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
assert.deepEqual(results[4].asn,{number:64500,name:"Example Network"})
assert.equal(results[8].asn.name, "Shenzhen Tencent Computer Systems Company Limited")
assert.equal(results[9].asn, undefined)
assert.deepEqual(results[5].alibaba.asns,[37963,45102])
get("#batch").onclick()
get("textarea").value = expanded.join(" ")
await submit()
assert.match(rows()[0][3], /Microsoft Azure .* OpenAI .* GPTBot, OAI-SearchBot/)
assert.equal(rows()[5][3], "Alibaba · AS37963, AS45102")
get("textarea").value = many.join(" ")
await submit()
assert.equal(get("#api-page").textContent, "1 / 3")
assert.equal(JSON.parse(get("#json").textContent).results.length, 100)
get("#api-next").onclick()
get("#api-next").onclick()
assert.equal(get("#api-next").disabled, true)
assert.deepEqual(JSON.parse(get("#json").textContent), {results:[cold.at(-1)]})
assert.ok(get("#curl").textContent.endsWith(`-d '{"ips":["10.0.1.200"]}'`))
get("#api-prev").onclick()
assert.equal(JSON.parse(get("#json").textContent).results[0].ip, "10.0.1.100")
const {showPreview} = await import("../web/preview.mjs")
const escaped = {ip:"2001:db8::1", label:'<em>"hello"</em>', active:true, value:null, n:-1.2e-7}
showPreview([escaped], false, endpoint)
assert.equal(get("#curl").textContent, "curl -sS https://ipset.9farm.com/ip=2001:db8::1")
showPreview([escaped], false, endpoint + "lookup")
assert.equal(get("#curl").textContent, "curl -sS 'https://ipset.9farm.com/lookup?ip=2001%3Adb8%3A%3A1'")
assert.deepEqual(JSON.parse(get("#json").textContent), escaped)
for (const type of ["key","string","literal","number"]) {
  assert.ok(get("#json").children.some(el => el.className === "json-" + type))
}
// A delayed visitor response only adds the example after an edit.
get("#single").onclick()
get("#clear").onclick()
storage.set("ipset.lastQuery.v1", "{")
let finish
globalThis.fetch = (path, options) => String(path) === endpoint
  ? new Promise(resolve => { finish = resolve }) : network(path, options)
// A key such as Shift never fires input, but must still stop autofill.
const placeholder = get("#ip").placeholder
await import("../web/app.mjs?keydown")
assert.notEqual(get("#ip").placeholder, placeholder)
get("#ip").dispatchEvent(new Event("keydown"))
assert.equal(get("#ip").placeholder, placeholder)
finish(Response.json({ip:"192.0.2.9", country:"XX"}))
await new Promise(resolve => setImmediate(resolve))
assert.equal(get("#visitor-ip").textContent, "192.0.2.9")
assert.equal(get("#ip").value, "")
assert.equal(get("#lookup").disabled, true)
assert.equal(get("#result").hidden, true)
assert.equal(storage.size, 0)

await import("../web/app.mjs?delayed")
get("#ip").value = "8.8.8.8"
get("form").oninput()
get("#ip").value = ""
get("form").oninput()
finish(Response.json({ip:"1.2.3.4", country:"US"}))
await new Promise(resolve => setImmediate(resolve))
assert.equal(get("#visitor-ip").textContent, "1.2.3.4")
assert.equal(get("#ip").value, "")
assert.equal(get("#lookup").disabled, true)
assert.equal(get("#result").hidden, true)
assert.equal(storage.size, 0)
Object.defineProperty(globalThis, "localStorage", {get() { throw new Error("blocked") }})
get("#ip").value = "10.0.1.3"
await submit()
assert.equal(rows()[0][0], "10.0.1.3")
get("#clear").onclick()
console.log("Pages visitor, cold/warm, offline, cancellation and batch tests passed")
