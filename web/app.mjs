import {query, visitor} from "./query.mjs"
import {clearPreview, showPreview} from "./preview.mjs"

const $ = selector => document.querySelector(selector)
const input = $("#ip"), area = $("textarea")
const placeholder = input.placeholder
const result = $("#result"), message = $("#message")
const names = new Intl.DisplayNames(["en"], {type:"region"})
let active
let field = input, revision = 0

function routeLabel(details) {
  return details.asn ? "AS" + details.asn : details.asns?.map(n => "AS" + n).join(", ")
}

function providerLabel(row) {
  const isp = row.isp ? row.isp.name + " · " + routeLabel(row.isp) : ""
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
  $("#copy").textContent = "复制结果"
}

function mode(batch) {
  field = batch ? area : input
  cancelQuery()
  input.hidden = batch
  area.hidden = !batch
  $("#single").setAttribute("aria-pressed", !batch)
  $("#batch").setAttribute("aria-pressed", batch)
  field.focus()
}

$("#single").onclick = () => mode(false)
$("#batch").onclick = () => mode(true)
$("#clear").onclick = () => {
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
  const text = field.value.trim()
  if (!text) {
    message.textContent = "请先输入 IP 地址"
    field.focus()
    return
  }
  const addresses = field === area ? text.split(/[\s,，]+/).filter(Boolean) : [text]
  if (!addresses.length || addresses.length > 1000) {
    message.textContent = "每次请输入 1 至 1,000 个地址"
    return
  }
  const endpoint = $("#local-only").checked ? null : $("form").dataset.worker
  active = new AbortController()
  setLoading(true)
  let answers
  try {
    answers = await query(addresses, endpoint, active.signal)
  } catch {
    if (id === revision) {
      setLoading(false)
      message.textContent = "查询失败，请检查网络后重试。"
    }
    return
  }
  if (id === revision) render(addresses, answers, "查询结果")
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
  $("#copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(rows.map(row => row.join("\t")).join("\n"))
      $("#copy").textContent = "已复制"
    } catch {
      $("#copy").textContent = "请手动复制表格"
    }
  }
}

// The no-parameter response already contains a complete result. Don't load
// indexes or send the detected address back in a second request.
async function showVisitor() {
  const endpoint = $("form").dataset.worker
  if (!endpoint || input.value || $("#local-only").checked) return
  const controller = new AbortController()
  active = controller
  const timeout = setTimeout(() => controller.abort(), 8000)
  input.placeholder = "正在获取公网 IP…"
  let row
  try {
    row = await visitor(endpoint, controller.signal)
  } catch {
    // Detection is optional. Manual and local queries are still available.
    return
  } finally {
    clearTimeout(timeout)
    input.placeholder = placeholder
  }
  if (controller.signal.aborted || input.value || $("#local-only").checked) return
  input.value = row.ip
  updateButton()
  render([row.ip], [row], "我的公网 IP")
}

updateButton()
showVisitor()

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
