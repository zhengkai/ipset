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
const files = []
globalThis.fetch = async path => {
  assert.match(path, /^\.\/(manifest\.json|ipv[46]\.bin)$/)
  files.push(path)
  return new Response(readFileSync(process.argv[2] + "/" + path))
}
await import("../web/app.mjs")
assert.deepEqual(files, ["./manifest.json"])
const submit = () => get("form").onsubmit({preventDefault() {}})
const codes = () => get("tbody").children.map(row => row.children[2].textContent)
get("input").value = "10.0.1.3"
await submit()
assert.deepEqual(codes(), ["CN"])
assert.deepEqual(files, ["./manifest.json", "./ipv4.bin"])
get("#batch").onclick()
get("textarea").value = "10.0.1.4\n2001:db8:1::1，127.0.0.1 invalid"
await submit()
assert.deepEqual(codes(), ["CN","US","XX","—"])
assert.match(get("#summary").textContent, /已识别 2 · 未知 1 · 格式错误 1/)
await submit()
assert.deepEqual(files, ["./manifest.json", "./ipv4.bin", "./ipv6.bin"])
get("#clear").onclick()
assert.equal(get("textarea").value, "")
assert.equal(get("#result").hidden, true)
console.log("Pages single and batch queries, lazy loading and clear passed")
