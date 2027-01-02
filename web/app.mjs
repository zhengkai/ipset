import {parseIP} from "./ip.mjs"
import {query, visitor, validResult} from "./query.mjs"
import {clearPreview, copyButton, copyLabel, showPreview} from "./preview.mjs"

const $ = selector => document.querySelector(selector)
const input = $("#ip"), area = $("textarea")
const placeholder = input.placeholder
const result = $("#result"), message = $("#message")
const names = new Intl.DisplayNames(["en"], {type:"region"})
const lastQuery = "ipset.lastQuery.v1"
let active
let field = input, revision = 0

function routeLabel(details) {
  // Top-level origins are objects, while provider details use numeric IDs.
  const origins = details.asn ? [details.asn] : details.asns
  return origins?.map(origin => "AS" + (origin.number ?? origin)).join(", ")
}

function providerLabel(row) {
  const isp = row.isp ? [row.isp.name, routeLabel(row)].filter(Boolean).join(" · ") : ""
  if (!row.provider) return isp
  const details = row[row.provider]
  const region = details.region ?? details.regions?.join(", ")
  const label = {aws:"AWS", google:details.cloud ? "Google Cloud" : "Google", cloudflare:"Cloudflare",
    microsoft:"Microsoft Azure", openai:"OpenAI", netflix:"Netflix", alibaba:"Alibaba", tencent:"Tencent"}
  const agent = row.openai && row.provider !== "openai" ? "OpenAI · " + row.openai.services.join(", ") : ""
  return [isp, label[row.provider] ?? row.provider, region, details.services?.join(", "), details.cidr,
    routeLabel(details), agent]
    .filter(Boolean).join(" · ")
}

function setLoading(loading) {
  result.inert = loading
  result.setAttribute("aria-busy", String(loading))
  message.textContent = loading ? "正在查询…" : ""
}

function updateButton() {
  $("#lookup").disabled = !field.value.trim()
}

function cancelQuery() {
  active?.abort()
  revision++
  input.placeholder = placeholder
  updateButton()
  setLoading(false)
  $("#result-title").textContent = "上次结果"
  copyLabel($("#copy"), "复制结果")
}

function mode(batch, focus = true) {
  field = batch ? area : input
  cancelQuery()
  input.hidden = batch
  area.hidden = !batch
  $("#single").setAttribute("aria-pressed", !batch)
  $("#batch").setAttribute("aria-pressed", batch)
  if (focus) field.focus()
}

function forgetQuery() {
  try {
    localStorage.removeItem(lastQuery)
  } catch {
    // Storage may be disabled.
  }
}

function addressesFor(text, batch) {
  return batch ? text.split(/[\s,，]+/).filter(Boolean) : [text.trim()]
}

// Restore the displayed snapshot without sending a saved list over the network.
function restoreQuery() {
  try {
    const saved = localStorage.getItem(lastQuery)
    if (!saved) return false
    const {batch, text, answers} = JSON.parse(saved)
    if (typeof batch !== "boolean" || typeof text !== "string" || !Array.isArray(answers)) return false
    const addresses = addressesFor(text, batch)
    if (addresses.length > 1000 || addresses.length !== answers.length || !answers.some(Boolean) ||
        !answers.every((row, i) => parseIP(addresses[i])
          ? validResult(row) && row.ip === addresses[i] : row === null)) return false
    // Older snapshots also stored ASN and source fields inside isp.
    for (const row of answers) {
      if (row?.isp) row.isp = {id:row.isp.id, name:row.isp.name}
    }
    mode(batch, false)
    field.value = text
    updateButton()
    render(addresses, answers, "上次结果")
    return true
  } catch {
    // A corrupt record or blocked storage must not prevent a new query.
    forgetQuery()
    return false
  }
}

$("#single").onclick = () => mode(false)
$("#batch").onclick = () => mode(true)
$("#clear").onclick = () => {
  forgetQuery()
  field.value = ""
  cancelQuery()
  result.hidden = true
  $("tbody").replaceChildren()
  $("#copy").onclick = null
  clearPreview()
  field.focus()
}
$("form").oninput = cancelQuery
for (const button of document.querySelectorAll(".examples button")) {
  button.onclick = () => {
    field.value = field === area && field.value.trim()
      ? field.value.trim() + "\n" + button.textContent : button.textContent
    $("form").requestSubmit()
  }
}

$("form").onsubmit = async event => {
  event.preventDefault()
  cancelQuery()
  const id = revision
  const text = field.value
  if (!text.trim()) {
    message.textContent = "请先输入 IP 地址"
    field.focus()
    return
  }
  const batch = field === area
  const addresses = addressesFor(text, batch)
  if (!addresses.length || addresses.length > 1000) {
    message.textContent = "每次请输入 1 至 1,000 个地址"
    return
  }
  active = new AbortController()
  setLoading(true)
  let answers
  try {
    answers = await query(addresses, $("form").dataset.worker, active.signal)
  } catch {
    if (id === revision) {
      setLoading(false)
      message.textContent = "查询失败，请检查网络后重试。"
    }
    return
  }
  if (id !== revision) return
  render(addresses, answers, "查询结果")
  if (answers.some(Boolean)) {
    try {
      localStorage.setItem(lastQuery, JSON.stringify({batch, text, answers}))
    } catch {
      // Queries still work if storage is unavailable or full.
    }
  }
}

function render(addresses, answers, title) {
  const rows = answers.map((row, i) => {
    if (!row) return [addresses[i], "Invalid IP", "—", ""]
    const code = row.country
    return [row.ip, code === "XX" ? "Unknown" : names.of(code), code, providerLabel(row)]
  })
  const body = $("tbody")
  body.replaceChildren()
  for (const row of rows) {
    const tr = body.insertRow()
    for (const value of row) tr.insertCell().textContent = value
  }
  setLoading(false)
  $("#result-title").textContent = title
  const invalid = rows.filter(row => row[2] === "—").length
  const unknown = rows.filter(row => row[2] === "XX").length
  $("#summary").textContent = field === area
    ? `共 ${rows.length} 个地址 · 已识别 ${rows.length - invalid - unknown} · 未知 ${unknown} · 格式错误 ${invalid}`
    : ""
  result.hidden = false
  clearPreview()
  showPreview(answers, field === area, $("form").dataset.worker)
  copyButton($("#copy"), "复制结果", rows.map(row => row.join("\t")).join("\n"))
}

// The no-parameter response already contains a complete result. Don't load
// indexes or send the detected address back in a second request.
async function showVisitor(autofill) {
  const endpoint = $("form").dataset.worker
  if (!endpoint) return
  const initialRevision = revision
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8000)
  // A keydown can precede input or leave the field empty. Keep the example
  // request running without canceling any manual query.
  function stopAutofill() {
    autofill = false
    input.placeholder = placeholder
  }
  if (autofill) {
    input.placeholder = "正在获取公网 IP…"
    input.addEventListener("keydown", stopAutofill, {once:true})
  }
  let row
  try {
    row = await visitor(endpoint, controller.signal)
  } catch {
    // Detection is optional. Manual and local queries are still available.
    return
  } finally {
    clearTimeout(timeout)
    input.removeEventListener("keydown", stopAutofill)
    input.placeholder = placeholder
  }
  if (controller.signal.aborted) return
  const example = $("#visitor-ip")
  example.textContent = row.ip
  example.hidden = false
  if (!autofill || revision !== initialRevision || input.value) return
  input.value = row.ip
  updateButton()
  render([row.ip], [row], "我的公网 IP")
}

const restored = restoreQuery()
if (!restored) updateButton()
showVisitor(!restored && !input.value)

fetch("./manifest.json").then(r => r.json()).then(data => {
  if (data.legacy) $("#providers").hidden = true
  const lists = Object.entries(data.providers?.lists ?? {})
  $("#list-count").textContent = lists.length
  for (const [name, counts] of lists) {
    const label = $("#count-" + name)
    if (label) label.textContent = ["ipv4", "ipv6"].filter(k => counts[k])
      .map(k => "IPv" + k.at(-1) + " " + counts[k].toLocaleString("en-US") + " 段").join(" · ")
  }
  for (const key of ["ipv4","ipv6"]) {
    $("#" + key).textContent = data[key].ranges.toLocaleString("zh-CN")
  }
  $("#updated").textContent = data.legacy ? "旧版测试快照" :
    "更新于 " + new Date(data.updated).toLocaleString("zh-CN", {dateStyle:"medium", timeStyle:"short"})
}).catch(() => { $("#updated").textContent = "统计信息加载失败" })
