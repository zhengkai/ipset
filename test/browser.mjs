// Run against the same temporary data as pages.mjs, in the runner's Chrome.
import {execFile} from "node:child_process"
import {readFileSync} from "node:fs"
import {createServer} from "node:http"
import {promisify} from "node:util"
import {extname} from "node:path"

const types = {".html":"text/html", ".css":"text/css", ".svg":"image/svg+xml",
  ".mjs":"text/javascript", ".json":"application/json", ".bin":"application/octet-stream",
  ".txt":"text/plain", ".zip":"application/zip"}
const server = createServer((req, res) => {
  const path = req.url
  if (path === "/visitor.json") {
    res.writeHead(200, {"Content-Type":types[".json"]})
    return res.end(JSON.stringify({ip:"2001:db8:1::1", country:"US"}))
  }
  if (!/^\/(providers\/)?[\w.-]+$/.test(path) || !types[extname(path)]) return res.writeHead(404).end()
  const dir = path === "/browser.html" ? "test" : /\.(bin|json|zip|txt)$/.test(path) ? process.argv[2] : "web"
  try {
    let data = readFileSync(dir + (path.endsWith(".bin") ? "/bin" : "") + path)
    if (path === "/index.html") {
      data = data.toString().replace('data-worker="https://ipset.9farm.com/"',
        'data-worker="http://127.0.0.1:' + server.address().port + '/visitor.json"')
    }
    res.writeHead(200, {"Content-Type":types[extname(path)], "Content-Security-Policy":"connect-src 'self'"})
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
try {
  const url = "http://127.0.0.1:" + server.address().port + "/browser.html"
  const {stdout} = await promisify(execFile)("google-chrome", [
    "--headless", "--disable-gpu", "--virtual-time-budget=10000", "--dump-dom", url
  ], {timeout:30000})
  if (!stdout.includes("<output>Passed</output>")) throw new Error(stdout.slice(0,500))
  console.log("Chrome query, icon and layout checks passed at 320px, 375px and 1280px")
} finally {
  server.close()
}
