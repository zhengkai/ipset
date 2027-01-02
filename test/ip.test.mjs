import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync, readdirSync, existsSync} from "node:fs"
import {parseIP, openIndex} from "../web/ip.mjs"
import {handler} from "../worker/api.mjs"

test("strict IPv4, IPv6, mapped addresses", () => {
  assert.deepEqual(parseIP("255.255.255.255"), [0xffffffff])
  assert.deepEqual(parseIP("::"), [0, 0, 0, 0])
  assert.deepEqual(parseIP("2001:DB8::ffff:1"), [0x20010db8, 0, 0, 0xffff0001])
  assert.deepEqual(parseIP("::ffff:8.8.8.8"), [0x08080808])
  assert.deepEqual(parseIP("64:ff9b::8.8.8.8"), [0x0064ff9b, 0, 0, 0x08080808])
  for (const s of ["", "1", "1.1.1", "256.0.0.0", "01.1.1.1", "01.1.1.-1", ":::", "::1::",
    ":::2", "1:2:3:4:5:6:7:8::", "fe80::1%en0", "1:2:3:4:5:6:7:8:", "::ffff:1.2.3", "abcd::g"]) {
    assert.equal(parseIP(s), null, s)
  }
})

function sample(family, width, entries) {
  const data = Buffer.alloc(8 + entries.length * (width + 2))
  data.write("IPS1")
  data[4] = family
  data[5] = width
  entries.forEach(([ip, cc], i) => {
    const offset = 8 + (width + 2) * i
    const words = parseIP(ip)
    for (let k = 0; k < width; k += 4) data.writeUInt32BE(words[k / 4], offset + k)
    data.write(cc, offset + width)
  })
  return openIndex(data.buffer, family)
}

const v4 = sample(4, 4, [["8.8.8.0", "US"], ["8.8.9.0", "XX"], ["255.255.255.255", "CN"]])
const v6 = sample(6, 8, [["2001:db8::", "JP"], ["2001:db8:0:1::", "XX"]])
test("lookup includes both bounds and excludes gaps", () => {
  assert.equal(v4(parseIP("8.8.7.255")), "XX")
  assert.equal(v4(parseIP("8.8.8.0")), "US")
  assert.equal(v4(parseIP("8.8.8.255")), "US")
  assert.equal(v4(parseIP("8.8.9.0")), "XX")
  assert.equal(v4(parseIP("255.255.255.255")), "CN")
  assert.equal(v6(parseIP("2001:db8::ffff:ffff:ffff:ffff")), "JP")
  assert.equal(v6(parseIP("2001:db8:0:1::")), "XX")
  const fine = sample(6, 16, [["2001:db8::1","CN"],["2001:db8::2","XX"]])
  assert.equal(fine(parseIP("2001:db8::1")), "CN")
  assert.equal(fine(parseIP("2001:db8::2")), "XX")
  assert.throws(() => openIndex(new ArrayBuffer(12), 4))
})

test("Worker redirects /web to the public query page", () => {
  const fetch = handler(v4, v6, () => null, () => null, () => null)
  const call = (path, method) => fetch(new Request("https://localhost" + path, {method}))
  for (const path of ["/web", "/web/", "/web?ip=8.8.8.8"]) {
    for (const method of ["GET", "HEAD"]) {
      const response = call(path, method)
      assert.equal(response.status, 302)
      assert.equal(response.headers.get("location"), "https://zhengkai.github.io/ipset/")
      assert.equal(response.headers.get("cache-control"), "no-store")
    }
  }
  assert.equal(call("/web", "POST").status, 405)
  assert.equal(call("/web/other", "GET").status, 404)
})

test("path IP and query IP use the same lookup", async () => {
  const fetch = handler(v4, v6, () => null, () => null, () => null)
  const call = (path, method = "GET") => fetch(new Request("https://localhost/" + path,
    {method, headers:{"CF-Connecting-IP":"1.1.1.1"}}))
  for (const ip of ["8.8.8.8", "2001:db8::1", "2001%3Adb8%3A%3A1", "::ffff:8.8.8.8", "10.0.0.1"]) {
    const response = call("ip=" + ip)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), await call("?ip=" + ip).json())
  }
  assert.equal(await call("ip=8.8.8.8?format=text").text(), "US")
  for (const path of ["ip=", "ip=bad", "ip=%", "ip=8.8.8.8?ip=::", "ip=::?format=bad"]) {
    assert.equal(call(path).status, 400, path)
  }
  assert.equal(call("ip=8.8.8.8/other").status, 404)
  assert.equal(call("ip=8.8.8.8", "OPTIONS").headers.get("Access-Control-Allow-Methods"), "GET, OPTIONS")
  assert.equal(call("ip=8.8.8.8", "POST").status, 405)
})

test("Worker contract", async () => {
  const fetch = handler(v4, v6, () => null, () => null, () => null)
  const call = (path, options) => fetch(new Request("https://localhost/" + path, options))
  const response = call("?ip=8.8.8.8")
  assert.deepEqual(await response.json(), {ip:"8.8.8.8",country:"US"})
  assert.equal(response.headers.get("cache-control"), "no-store")
  assert.equal(await call("?format=text", {headers:{"CF-Connecting-IP":"2001:db8::4"}}).text(), "JP")
  assert.equal(await call("?ip=10.0.0.1&format=text").text(), "XX")
  for (const path of ["", "?ip=", "?ip=8.8.8.8&ip=::", "?ip=x", "?ip=::&format=bad"]) {
    assert.equal(call(path).status, 400)
  }
  assert.equal(call("", {method:"OPTIONS"}).status, 204)
  assert.equal(call("", {method:"PUT"}).status, 405)
  const post = body => call("", {method:"POST", body})
  const batch = await post(JSON.stringify({ips:["8.8.8.8","::","8.8.8.8"]}))
  assert.deepEqual((await batch.json()).results.map(r => r.country), ["US","XX","US"])
  for (const ips of [null, [null], [1], [], ["::","bad"], Array(101).fill("::")]) {
    assert.equal((await post(JSON.stringify({ips}))).status, 400)
  }
  assert.equal((await post("{")).status, 400)
  assert.equal((await post("x".repeat(8193))).status, 413)
  assert.equal(call("favicon.ico").status, 404)
})

const dir = process.env.IPSET_DATA ?? "build/data"
for (const family of [4,6]) {
  const path = dir + "/ipv" + family
  test("compiled index matches both ends of every IPv" + family + " CIDR", {skip: !existsSync(dir)}, () => {
    const data = readFileSync(dir + "/bin/ipv" + family + ".bin")
    const lookup = openIndex(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), family)
    let count = 0
    for (const file of readdirSync(path)) {
      const cc = file.slice(0, 2).toUpperCase()
      for (const line of readFileSync(path + "/" + file,"utf8").trim().split("\n")) {
        const [ip,bits] = line.split("/")
        const key = parseIP(ip)
        assert.equal(lookup(key), cc, line)
        const end = key.map((word,i) => word + 2 ** Math.min(32, Math.max(0, (i+1)*32 - bits)) - 1)
        assert.equal(lookup(end), cc, line)
        count++
      }
    }
    assert.ok(count > 0)
  })
}
