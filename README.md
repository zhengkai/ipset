# IPSet

**[在线查询](https://zhengkai.github.io/ipset/) · [数据下载](https://github.com/zhengkai/ipset#按用途下载) · [API 文档](#worker-api)**

直接在浏览器中输入 IPv4 或 IPv6，点击「查询」查看登记国家或地区。选择「批量查询」可一次粘贴最多 1,000 个地址，支持换行、逗号或空格分隔，结果可一键复制。无需 GitHub 账号、Fork 仓库或运行工作流。

结果下方提供可复制的 curl 命令和高亮 JSON。单查用 GET，批量用 POST，按输入顺序保留重复项并跳过无效地址。每组最多 100 个地址，可以翻组查看和复制。预览使用当前查询结果，不额外发请求。在终端执行命令会把对应的 IP 发送给 Worker。

浏览器只保存最近一次成功的手动查询。再次打开会直接恢复查询模式、原始输入和上次结果，无需重新发送地址。点击「查询」可更新结果，点击「清空」会删除这条本地记录。批量查询至少有一个有效地址才会保存，失败或取消的查询不会覆盖记录。禁用浏览器本地存储时仍可查询。

每次打开页面时，浏览器向 [查询接口](https://ipset.9farm.com/) 发送一次不带参数的请求，将当前公网 IP 加到「试一试」末尾。点击它可直接查询，批量模式下会追加到列表末尾。没有保存记录时，页面还会自动填入该地址并显示归属。使用代理或 VPN 时，看到的可能是出口地址。自动查询不加载地址索引，也不会覆盖手动输入。单查和批量输入为空时，查询按钮变灰并禁用。

首次手动查询有效地址时并行下载对应地址族的国家、ASN 索引和共享的厂商索引。**索引尚未就绪时，页面也会将有效 IP 发给 [Worker](https://ipset.9farm.com/ip=8.8.8.8)**，优先显示先成功的结果。索引下载完成后，同一页面内该地址族的查询都在本地完成。

登记地可能与实际使用地不同，尤其是跨国运营商、云服务和 Anycast 地址。详见 [RIR 统计格式](https://www.apnic.net/about-apnic/corporate-documents/documents/resource-guidelines/rir-statistics-exchange-format/)。

## 数据

默认分支 [`data`](https://github.com/zhengkai/ipset) 提供以下下载文件。项目每天检查五家区域互联网注册机构（RIR）的分配记录、路由和厂商列表，有变化时更新数据。

| 文件 | 内容 |
| --- | --- |
| [ipv4/cn.txt](https://raw.githubusercontent.com/zhengkai/ipset/data/ipv4/cn.txt)、[ipv6/cn.txt](https://raw.githubusercontent.com/zhengkai/ipset/data/ipv6/cn.txt) | 国家和地区代码小写，每行一个 CIDR，按地址升序 |
| [country.mmdb](https://raw.githubusercontent.com/zhengkai/ipset/data/country.mmdb) | MaxMind DB 格式，每条记录仅含 `country.iso_code`，例如 `{"country":{"iso_code":"US"}}` |
| [ipv4.json](https://raw.githubusercontent.com/zhengkai/ipset/data/ipv4.json) · [bin/ipv4.bin](https://raw.githubusercontent.com/zhengkai/ipset/data/bin/ipv4.bin)、[ipv6.json](https://raw.githubusercontent.com/zhengkai/ipset/data/ipv6.json) · [bin/ipv6.bin](https://raw.githubusercontent.com/zhengkai/ipset/data/bin/ipv6.bin) | IPv4、IPv6 登记国家或地区代码 |
| [asn4.json](https://raw.githubusercontent.com/zhengkai/ipset/data/asn4.json) · [bin/asn4.bin](https://raw.githubusercontent.com/zhengkai/ipset/data/bin/asn4.bin)、[asn6.json](https://raw.githubusercontent.com/zhengkai/ipset/data/asn6.json) · [bin/asn6.bin](https://raw.githubusercontent.com/zhengkai/ipset/data/bin/asn6.bin) | 全球路由来源 ASN 及名称索引 |
| [provider.json](https://raw.githubusercontent.com/zhengkai/ipset/data/provider.json) · [bin/provider.bin](https://raw.githubusercontent.com/zhengkai/ipset/data/bin/provider.bin) | 厂商、公开请求出口和部分路由来源的双栈索引 |
| [厂商 IP 列表](https://zhengkai.github.io/ipset/#providers) · [全部下载 ZIP](https://zhengkai.github.io/ipset/providers/ipset-providers.zip) | `providers/<厂商>.txt` 每行一个 CIDR，IPv4 在前，IPv6 在后。可按厂商下载并查阅官方来源 |
| [manifest.json](https://raw.githubusercontent.com/zhengkai/ipset/data/manifest.json) | 查询索引最后变更时间（UTC）、连续地址段数、CIDR 数、冲突区间数和索引大小 |

五份 JSON 下载文件都是按地址升序排列的数组，每行一个区间。`start` 和 `end` 均为 IP 字符串，包含首尾地址，未命中区间省略。双栈的 `provider.json` 先列 IPv4 再列 IPv6。其他字段与查询 API 一致，国家文件提供 `country`，ASN 文件提供 `asn` 或 `asns`，厂商文件保留区域、服务、运营商等详情。

```json
[
{"start":"1.0.0.0","end":"1.0.0.255","country":"AU"}
]
```

原先直接下载二进制索引的客户端需要在文件名前加 `bin/`。Pages 上的索引 URL 保持不变。

需要整套数据时，只克隆默认分支即可。后续在干净的工作区运行 `git pull --rebase` 更新。

```bash
git clone --single-branch https://github.com/zhengkai/ipset.git ipset-data
git -C ipset-data pull --rebase
```

厂商 TXT 对应查询索引中实际命中的地址。每家内部合并连续区间，省略服务标签和区域。比如同时命中 Azure 和 OpenAI 的地址会出现在两份 TXT 中。各文件的 IPv4、IPv6 网段数见 `manifest.json` 的 `providers.lists`。

[raw 分支](https://github.com/zhengkai/ipset/tree/raw) 保存 AFRINIC、APNIC、ARIN、LACNIC 和 RIPE NCC 的原始文本。各来源 URL 见 [下载脚本](scripts/download.sh)。厂商和路由快照保存在同一分支的 `aws/`、`google/`、`cloudflare/`、`microsoft/`、`openai/` 和 `ris/` 子目录。分发或使用前请了解各数据源的使用条款。

RIS 路由表解压后按原文保存为 `ris/IPv4` 和 `ris/IPv6`。在 `raw` 分支运行 `git diff HEAD^ HEAD -- ris/IPv4` 可逐行比较最近两次快照的 IPv4 路由。

编译器检查各文件的 IPv4 和 IPv6 汇总行及记录数。IPv4 按起点和数量确定区间，IPv6 按前缀长度确定区间。合并相邻同归属地址后切分成精确 CIDR。未分配、保留或登记地冲突的部分不写入分国列表和 MMDB，查询时返回 XX。

## Worker API

[在线示例](https://ipset.9farm.com/ip=8.8.8.8)

浏览器可直接打开[在线查询页](https://zhengkai.github.io/ipset/)。为兼容旧链接，`GET` 和 `HEAD` 访问 `/web` 或 `/web/` 会收到 302 跳转，查询参数不会转发。

单查可用 `GET /ip=<地址>`，与 `GET /?ip=<地址>` 等价。IPv6 地址直接写在路径中，无需方括号。在 Bash 和 zsh 中，前两条命令无需引号。带 `?` 或 `&` 时请给 URL 加引号。

```bash
curl https://ipset.9farm.com/ip=8.8.8.8
curl https://ipset.9farm.com/ip=2001:4860:4860::8888

base=https://ipset.9farm.com
curl "$base/?ip=2001:4860:4860::8888&format=text"
curl "$base/"
curl "$base/" -H 'Content-Type: application/json' -d '{"ips":["8.8.8.8","18.192.0.1"]}'
```

第一条命令的示例响应为

```json
{"ip":"8.8.8.8","country":"US","asn":{"number":15169,"name":"Google LLC"},"provider":"google","google":{"cloud":false}}
```

- GET 默认返回 JSON，`country` 始终在顶层，不包含本地化名称。`format=text` 只返回两位代码。
- `POST /` 接收 1 至 100 个地址的 JSON 对象，正文最多 8 KiB。按输入顺序返回 `{"results":[...]}`，每项与 GET 的 JSON 一致。任一地址无效会拒绝整批请求。
- 省略 `ip` 时，用 Cloudflare 提供的 `CF-Connecting-IP` 查询同一份登记库。IPv4 映射地址按 IPv4 查询。
- 未知地址返回 HTTP 200 和 `XX`。无效或重复的 IP 参数、非法格式返回 HTTP 400。
- 允许跨域读取。服务不需要 KV、D1 或 R2。公开接口会消耗账号的 [Workers 请求额度](https://developers.cloudflare.com/workers/platform/limits/)，批量任务推荐在浏览器本地执行。

### ASN 字段

[RIPE RIS](https://ris.ripe.net/docs/ris-whois/) 提供 IPv4 和 IPv6 路由，按最长匹配前缀识别来源自治系统。每个来源至少需要 10 个对等体观测到。更具体的路由观测不足或来源不明确时，不继承上级路由的 ASN。

单一来源用 `asn.number` 和 `asn.name` 表示编号和机构或网络全称。多个来源返回按编号升序排列的 `asns` 对象数组。没有可靠来源时省略两个字段。名称取自 [RIPE NCC 的 ASN 名录](https://ftp.ripe.net/ripe/asnames/asn.txt)，部分地址描述采用已核对的 [APNIC 机构登记](https://rdap.apnic.net/autnum/132203) 或网络名称。名称不可用时返回 `null`。登记描述可能与法律实体名称不同。

ASN 与国家和厂商独立匹配，未标记厂商也可有 ASN。运营商的 ASN 统一从顶层 `asn` 或 `asns` 读取，厂商详情内的数字编号保留。

### 厂商字段

仅匹配到厂商时添加 `provider` 和同名详情对象。云区域与 RIR 登记地相互独立。举例来说，下面的 AWS 地址在德国法兰克福区域，登记代码仍为 US。

```json
{"ip":"18.192.0.1","country":"US","asn":{"number":16509,"name":"Amazon.com, Inc."},"provider":"aws","aws":{"region":"eu-central-1","services":["AMAZON","EC2"]}}
```

- [AWS](https://ip-ranges.amazonaws.com/ip-ranges.json) 合并所有命中前缀的服务标签，排序去重后写入 `aws.services`。
- [Google](https://www.gstatic.com/ipranges/goog.json) 中命中 [Google Cloud](https://www.gstatic.com/ipranges/cloud.json) 的地址带有 `google.cloud: true` 和区域信息，其他 Google 地址为 `false`。AWS 和 Google 单个区域使用 `region`，多个区域使用 `regions` 数组。
- [Cloudflare](https://www.cloudflare.com/ips/) 仅覆盖官方公布的代理地址段，`cloudflare.cidr` 给出最长匹配前缀。不能据此判断所有 Cloudflare 服务，例如 1.1.1.1。
- [Microsoft Azure](https://www.microsoft.com/en-us/download/details.aspx?id=56519) 读取公有云的 Service Tags。将区域写入 `microsoft.region` 或 `microsoft.regions`，去重后的服务标签写入 `microsoft.services`。只覆盖该列表中的服务。
- [OpenAI](https://developers.openai.com/api/docs/bots) 按 [GPTBot](https://openai.com/gptbot.json)、[OAI-SearchBot](https://openai.com/searchbot.json)、[OAI-AdsBot](https://openai.com/adsbot.json) 和 [ChatGPT-User](https://openai.com/chatgpt-user.json) 的公开请求出口匹配。仅表明地址在列表内，不能验证某次请求的身份。若同时命中云厂商，`provider` 保留网络厂商，另附 `openai.services`。单独命中时 `provider` 为 `openai`。

```json
{"ip":"104.208.184.192","country":"US","asn":{"number":8075,"name":"Microsoft Corporation"},"provider":"microsoft","microsoft":{"region":"eastus2","services":["AzureCloud"]},"openai":{"services":["ChatGPT-User"]}}
```

### 按路由识别的网络

[RIPE NCC 的 RISwhois](https://ris.ripe.net/docs/ris-whois/) 提供 IPv4 和 IPv6 路由快照。以下网络仅依据这些 ASN 发布的路由识别，范围不完整，也无法区分云客户、视频流量或具体产品。ASN 登记可通过表中 ARIN 和 APNIC 的链接核对。

| provider | 机构 | 已核对的来源 ASN |
| --- | --- | --- |
| `netflix` | Netflix | [AS2906](https://rdap.arin.net/registry/autnum/2906) |
| `alibaba` | 阿里巴巴 | [AS37963](https://rdap.apnic.net/autnum/37963)、[AS45102](https://rdap.apnic.net/autnum/45102) |
| `tencent` | 腾讯 | [AS45090](https://rdap.apnic.net/autnum/45090)、[AS132203](https://rdap.apnic.net/autnum/132203) |

选择最长匹配的路由前缀。项目只采纳至少 10 个 RIS 对等体观测到的来源，标注 `source: "RIPE RIS"`。同一机构的多个来源用 `asns` 数组，单个用 `asn`。来源不明、观测不足或机构冲突时不沿用较短前缀的归属。使用数据前请阅读 [RIS 使用说明](https://www.ripe.net/analyse/internet-measurements/routing-information-service-ris/commercial-use/)。

### 中国运营商与科研网络

仅当 `country` 为 `CN` 且最长匹配路由的来源明确时，查询结果才附加 `isp`。它可以与云厂商字段共存。`isp.id` 对应 [下载区](https://zhengkai.github.io/ipset/#china-networks) 的 `providers/<id>.txt`，`isp.name` 返回中文简称。

[教育网示例](https://ipset.9farm.com/ip=101.6.6.6)

```json
{"ip":"101.6.6.6","country":"CN","asn":{"number":4538,"name":"China Education and Research Network Center"},"isp":{"id":"cernet","name":"教育网"}}
```

| isp.id | 网络 | APNIC 登记示例 |
| --- | --- | --- |
| `china-telecom` | 电信 | [AS4134](https://rdap.apnic.net/autnum/4134)、[AS4809](https://rdap.apnic.net/autnum/4809) |
| `china-unicom` | 联通 | [AS4837](https://rdap.apnic.net/autnum/4837)、[AS9929](https://rdap.apnic.net/autnum/9929) |
| `china-mobile` | 移动 | [AS9808](https://rdap.apnic.net/autnum/9808) |
| `cernet` | 教育网，含 CERNET2 | [AS4538](https://rdap.apnic.net/autnum/4538)、[AS23910](https://rdap.apnic.net/autnum/23910) |
| `cstnet` | 科技网 | [AS7497](https://rdap.apnic.net/autnum/7497) |
| `china-tietong` | 铁通 | [AS9394](https://rdap.apnic.net/autnum/9394)、[AS24138](https://rdap.apnic.net/autnum/24138) |
| `chinabtn` | 广电网 CHINABTN | [AS7641](https://rdap.apnic.net/autnum/7641)、[AS146838](https://rdap.apnic.net/autnum/146838) |

[完整 ASN 清单](plugins/ris/china.go) 包含部分省级网络和教育网节点，依据 APNIC 登记人工核对。每天按同一份 RIPE RIS 快照更新路由范围。未收录的 ASN、观测不足、不同机构共同宣告或登记冲突时省略 `isp`。这些信息只能说明路由来源，无法确定用户的地理位置、接入方式或套餐。纯文本响应和 MMDB 仍只提供国家代码。

### 插件与更新

每组来源独立实现一个 [Go 插件](plugins/)，在 [plugins.go](plugins/plugins.go) 注册。按路由匹配的网络共享 RIS 插件。下载或校验失败时整组复用上次能通过校验的原始文件并输出警告。无可用快照或两个独立的网络厂商插件覆盖同一 IP 时，构建失败，保留线上数据。

## 构建与验证

源码和构建脚本在 [`master` 分支](https://github.com/zhengkai/ipset/tree/master)。开发和提交拉取请求时请选择 `master` 作为目标分支。首次获取源码可运行以下命令。

```bash
git clone --single-branch --branch master https://github.com/zhengkai/ipset.git ipset-src
cd ipset-src
```

需要 Go 1.27、Bash、gzip、curl、Git、jq、Node.js 24+ 和 ShellCheck。Go 程序只使用标准库。Worker 和 Pages 没有第三方运行时依赖。GitHub Actions 和装有 google-chrome 的本地环境还会检查桌面与窄屏布局。

页面操作图标取自 [Tabler Icons v3.34.1](https://github.com/tabler/tabler-icons/tree/v3.34.1/icons/outline)，所选 SVG 与 MIT 许可一同保存在 [web/icons.svg](web/icons.svg)，随网站发布。

```bash
test/check.sh                  # 合成快照、查询测试及本地 Git 发布演练
scripts/download.sh            # 写入 build/raw
scripts/build.sh               # 写入 build/data
node --test test/*.test.mjs    # 校验所有 JSON 区间及 CIDR 首尾地址
node scripts/compare.mjs       # 比较几种表示的大小、gzip 和查询时间
scripts/pages.sh               # 写入 build/pages，用静态 HTTP 服务器预览
npx wrangler@4 dev             # 在仓库根目录启动 Worker
```

若已检出旧版 dist，可用 `scripts/build.sh -legacy tmp/data` 替代下载和编译两步做本地对比。旧版部分 IPv4 掩码无法还原原始数量，这些行会跳过。产物标有 `legacy: true`，发布脚本拒绝发布。

## 二进制格式

国家索引文件开头 8 字节依次是 ASCII 魔数 `IPS1`、地址族（4 或 6）、地址键字节数以及两个保留零字节。后续记录按起点递增，每条由网络字节序地址键和两个大写 ASCII 代码字节组成。

IPv4 键为 4 字节。IPv6 区间全部对齐到 /64 时只存高 8 字节，任一边界无法表示时全表用 16 字节。二分查找小于等于目标的最后一个起点。空洞起点写 XX，首条记录之前也返回 XX。参考实现见 [web/ip.mjs](web/ip.mjs)，测量见 [存储比较](think/worker/2027-01-01.md)。

厂商索引以 `IPP1` 开头，随后两个大端 uint32 分别存储 IPv4 和 IPv6 边界数。两张有序表依次写入完整的 4 或 16 字节地址和大端 uint16 字典编号。文件末尾为 UTF-8 JSON 数组，编号 0 为 null，表示未命中。

ASN 索引以 `ASN1` 开头，随后为地址族、键宽、两个保留零字节和大端 uint32 边界数。边界表每项由 4 或 16 字节地址及大端 uint32 字典相对偏移组成，偏移 0 表示空洞。字典首字节为零。每条记录由 uint16 来源数量和各来源的 uint32 编号、uint16 名称字节数、UTF-8 名称组成。所有整数均为大端，名称长度 0 表示未知。

## 维护与自动更新

网页源码在 master 的 `web/`，完整静态站点发布到 [pages 分支](https://github.com/zhengkai/ipset/tree/pages) 根目录。自行部署时，可修改或移除 `web/index.html` 表单的 `data-worker` 属性。未完成的验收和迁移事项见[维护者清单](TODO.md)。

启用 GitHub Pages 时选择 pages 分支根目录。部署 Worker 需要仓库 Secrets `CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_API_TOKEN` 及变量 `ENABLE_WORKER=true`。

默认分支 `data` 上的 [Refresh 工作流](https://github.com/zhengkai/ipset/actions/workflows/refresh.yml) 计划每天北京时间 08:16（UTC 00:16）运行，也支持手动触发。工作流检出 `master` 构建，Worker 使用同一版本的代码。下载、编译或测试失败时不会推送数据。

发布脚本会校验远端版本并原子推送以下分支。请在 `master` 修改源码、工作流和 [数据下载说明](data/README.md)，直接改动发布分支的内容会被覆盖。

| 分支 | 用途和提交历史 |
| --- | --- |
| `data` | 默认分支。依次保留固定空根提交、仅含 `.github` 的配置提交和最新数据快照。日常更新只替换第三个提交，配置变化时同步更新第二个提交。 |
| `raw` | 上游原始文件，保留最近 10 个有变化的快照。 |
| `pages` | 查询网站，只保留最新的一个根提交。 |

仅改网站或 Worker 时复用 data。仅改编译器时用已发布的 raw 重新编译。定时刷新、手动刷新或下载来源和插件变更时重新抓取。五份查询索引逐字节一致时，保留 `manifest.updated` 和 MMDB 的 `build_epoch`，它们表示查询索引的更新时间。

- Pages 仅在网站文件、索引、清单或厂商下载文件变化时构建。
- Worker 仅在五份索引、`worker/`、`wrangler.toml` 或共享的 `web/ip.mjs` 变化时部署。
- 只更新 raw、分国文本、五份 JSON 下载文件或 MMDB 时，两项部署都跳过。部署失败或首次启用服务时，可在手动运行 Refresh 时勾选 `redeploy`，强制重新部署已启用的服务。
