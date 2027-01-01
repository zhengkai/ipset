import {openIndex, parseIP, region} from "./ip.mjs"

const $ = selector => document.querySelector(selector)
const input = $("input"), area = $("textarea")
const result = $("#result"), message = $("#message")
const indexes = new Map()
let field = input, revision = 0

async function load(path) {
  const response = await fetch(path)
  if (!response.ok) throw new Error(path)
  return response
}

async function lookup(family) {
  if (!indexes.has(family)) {
    const pending = load(`./ipv${family}.bin`)
      .then(response => response.arrayBuffer())
      .then(data => openIndex(data, family))
      .catch(error => { indexes.delete(family); throw error })
    indexes.set(family, pending)
  }
  return indexes.get(family)
}

function reset() {
  revision++
  result.hidden = true
  message.textContent = ""
  $("#copy").textContent = "复制结果"
}

function mode(batch) {
  reset()
  input.hidden = batch
  area.hidden = !batch
  $("#single").setAttribute("aria-pressed", !batch)
  $("#batch").setAttribute("aria-pressed", batch)
  field = batch ? area : input
  field.focus()
}

$("#single").onclick = () => mode(false)
$("#batch").onclick = () => mode(true)
$("#clear").onclick = () => {
  field.value = ""
  $("tbody").replaceChildren()
  $("#copy").onclick = null
  reset()
  field.focus()
}
$("form").oninput = reset
for (const button of document.querySelectorAll(".examples button")) {
  button.onclick = () => {
    field.value = field === area && field.value.trim()
      ? field.value.trim() + "\n" + button.textContent : button.textContent
    $("form").requestSubmit()
  }
}

$("form").onsubmit = async event => {
  event.preventDefault()
  reset()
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
  const parsed = addresses.map(parseIP)
  const families = new Set(parsed.filter(Boolean).map(words => words.length === 1 ? 4 : 6))
  const readers = {}
  message.textContent = "正在加载 " + [...families].map(v => "IPv" + v).join(" 和 ") + " 地址库…"
  try {
    await Promise.all([...families].map(async v => { readers[v] = await lookup(v) }))
  } catch {
    if (id === revision) message.textContent = "地址库加载失败，请检查网络后重试。"
    return
  }
  if (id !== revision) return
  const rows = addresses.map((ip, i) => {
    const words = parsed[i]
    if (!words) return [ip, "格式错误", "—"]
    const code = readers[words.length === 1 ? 4 : 6](words)
    return [ip, region(code), code]
  })
  const body = $("tbody")
  body.replaceChildren()
  for (const row of rows) {
    const tr = body.insertRow()
    for (const value of row) tr.insertCell().textContent = value
  }
  message.textContent = ""
  const invalid = rows.filter(row => row[2] === "—").length
  const unknown = rows.filter(row => row[2] === "XX").length
  $("#summary").textContent = field === area
    ? `共 ${rows.length} 个地址 · 已识别 ${rows.length - invalid - unknown} · 未知 ${unknown} · 格式错误 ${invalid}`
    : ""
  result.hidden = false
  $("#copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(rows.map(row => row.join("\t")).join("\n"))
      $("#copy").textContent = "已复制"
    } catch {
      $("#copy").textContent = "请手动复制表格"
    }
  }
}

load("./manifest.json").then(r => r.json()).then(data => {
  for (const key of ["ipv4","ipv6"]) {
    $("#" + key).textContent = data[key].ranges.toLocaleString("zh-CN")
  }
  $("#updated").textContent = data.legacy ? "旧版测试快照" :
    "生成于 " + new Date(data.updated).toLocaleString("zh-CN", {dateStyle:"medium", timeStyle:"short"})
}).catch(() => { $("#updated").textContent = "统计信息加载失败" })
