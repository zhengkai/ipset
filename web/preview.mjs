const $ = selector => document.querySelector(selector)
const batchSize = 100

// Tokenize only the output of JSON.stringify. Insert strings as text nodes,
// including when a provider label contains markup or escaped quotes.
function highlight(code, json) {
  const parts = []
  let end = 0
  for (const match of json.matchAll(/"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/g)) {
    const token = match[0]
    parts.push(json.slice(end, match.index))
    end = match.index + token.length
    const span = document.createElement("span")
    if (token.startsWith('"')) span.className = json[end] === ":" ? "json-key" : "json-string"
    else span.className = /^[-\d]/.test(token) ? "json-number" : "json-literal"
    span.textContent = token
    parts.push(span)
  }
  parts.push(json.slice(end))
  code.replaceChildren(...parts)
}

function copyButton(button, label, text) {
  button.textContent = label
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text)
      button.textContent = "已复制"
    } catch {
      button.textContent = "请手动复制"
    }
  }
}

function quote(value) {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

export function clearPreview() {
  $("#api-preview").hidden = true
  $("#curl").textContent = ""
  $("#json").replaceChildren()
  for (const id of ["#api-prev", "#api-next", "#copy-curl", "#copy-json"]) $(id).onclick = null
}

export function showPreview(answers, batch, endpoint) {
  const rows = answers.filter(Boolean)
  $("#api-preview").hidden = !rows.length || !endpoint
  if ($("#api-preview").hidden) return

  const pages = Math.ceil(rows.length / batchSize)
  $("#api-pager").hidden = pages === 1
  $("#api-method").textContent = batch ? "POST" : "GET"
  $("#api-note").textContent = (answers.length !== rows.length ? "已跳过格式错误的地址。" : "") +
    (pages > 1 ? "每组最多 100 个地址。" : "") + "示例由当前结果生成。执行命令会把 IP 发送给 Worker。"

  function render(page) {
    const group = rows.slice(page * batchSize, (page + 1) * batchSize)
    const ips = group.map(row => row.ip)
    const url = new URL(endpoint)
    if (!batch) url.searchParams.set("ip", ips[0])
    let command = "curl -sS " + quote(url.href)
    if (batch) command += " -H 'Content-Type: application/json' -d " + quote(JSON.stringify({ips}))
    const json = JSON.stringify(batch ? {results: group} : group[0], null, 2)

    $("#curl").textContent = command
    highlight($("#json"), json)
    for (const block of document.querySelectorAll(".snippet pre")) block.scrollTop = 0
    copyButton($("#copy-curl"), "复制命令", command)
    copyButton($("#copy-json"), "复制 JSON", json)
    $("#api-page").textContent = (page + 1) + " / " + pages
    $("#api-prev").disabled = page === 0
    $("#api-next").disabled = page === pages - 1
    $("#api-prev").onclick = () => render(page - 1)
    $("#api-next").onclick = () => render(page + 1)
  }
  render(0)
}
