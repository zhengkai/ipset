# ip 段工具

（所有目录指基于 git 目录，而不是系统绝对路径）

原有项目（在 /tmp/ip-range 下）每天抓取各 nic 的数据（原始未经处理的内容，放在 raw 分支），根据这一数据，生成各国 ip 段数据（放在 data 分支，包含多种格式）  
将来也会提供主要大网络公司的数据

提供 github pages 和 cf worker 服务，检查 ip 归属信息

比较几种数据存储方式，寻找适合 worker js 的最优存储方式（数据在 /tmp/data 下）

参考原项目的 github action 做更新

raw 数据，只保留最近 10 个 commit

data 目录，只保留最后结果，1 个 commit

代码分支是 master

开发调试可以用 python 工具，但代码库里不得有 python  
尽量用 bash 下工具（如 awk jq），如果 bash + golang 都搞不定的再问我

有 `/think` 目录，第一层为模块/方向命名，第二层为日期（类似 `2006-01-02.md`），所有创建/改动的原因都把要点记录，同一天多次改动直接追加，不用修改前文，每次追加用 `# changelog 15:04:05` 开头

谨慎使用外部库，建立时间少于两年，或 star 少于 1000 的库能不用就不用，除非情况很特殊，再来问我

自己自动 git commit、push（如果冲突则 `pull --rebase`），message 使用前缀，如 feat: / fix: / chore: 等等

你在一个安全的隔离环境里，所有操作都直接操作（哪怕带 sudo，如可以重启 docker 服务用于调试），不用征求我的意见


我和你在对话里交代的，你认为跟上面有分歧的、遗漏的，及时补充在下面，方便将来维护

------

以上为管理员指令，不要改动。以下为 agent 记录，所有补充记在下面，如果有冲突，可能是管理员修改了指令，以上方为准修改下方

------

（补充内容）

## 项目约定

- 所有新提交（含自动发布）的标题和正文都用中文，保留 `feat:`、`fix:`、`chore:` 等类型前缀，技术名词可以保留英文。
- zhengkai/ipset 从头实现，替代 ip-range。旧仓库只供参考和迁移测试，生产构建不依赖它。tmp/ip-range 当前检出的是 dist，旧代码用 git -C tmp/ip-range show origin/master:<路径> 查看。
- 每次从同一批 RIR 原文生成 IPv4、IPv6 的分国 CIDR、country.mmdb 和查询索引。国家/地区表示登记信息，不能承诺实际使用位置。未知地址和地址段之间的空洞不能继承前段国家。
- 以 Cloudflare Workers 免费版为目标。GitHub Actions 离线编译，二进制随 Worker 部署，按请求在内存二分查找，不依赖 KV、D1 或外部查询。支持传入 IP，省略时查询访问者，支持 JSON 和纯文本。
- GitHub Pages 使用同一份索引在浏览器本地查询，不要求先部署 Worker。前端和 Worker 用原生 JavaScript，共享解析与查询逻辑，构建和发布用 Go、Bash。
- 需要管理员完成的外部配置和上线验证记入 TODO.md，不提交凭据或本地生成物。
- 多分支操作可在 tmp 下使用独立 Git 仓库。根目录保持 master，tmp/ipset-raw、tmp/ipset-data、tmp/ipset-pages 分别用于 raw、data、pages。tmp/data 是旧 ip-range 的 dist 样本，保留用于对比。首次使用先核对远端和分支，输出分支会重写历史，同步前检查有无本地改动。
- 项目使用 Go 1.27。测试和定时更新工作流统一从 go.mod 读取 Go 版本。
- GitHub Actions 的外部下载保留可调试日志，发请求前打印机构、尝试次数和 URL，保留 curl 进度与错误信息，记录耗时及实际数据版本。避免把凭据写入日志。
- 面向访客的主入口是公开的 GitHub Pages 查询网页。访客直接在浏览器操作，无需登录、Fork 或运行工作流。地址库按 IPv4、IPv6 懒加载。定时 Actions 负责后台刷新和发布，首次上线配置只写在维护者清单里。
- 网站发布到独立的 pages 分支，始终只保留一个无父提交的快照。网页源文件在 master 的 web/，pages 根目录包含完整静态站点及与 data 一致的索引和清单。
- 厂商数据放在 plugins/<厂商>/，在 plugins/plugins.go 静态注册。每个插件管理一组官方来源、解析校验和详情字段，共用下载器及 provider.bin。跨厂商重叠时报错，单厂商的多条记录由插件合并。
- Worker 的 country 始终在顶层，只用登记代码，不返回中文名称。命中厂商才有 provider 和同名详情对象，厂商区域不能覆盖国家。网页结果和复制内容默认使用英文，界面提示保留中文。中国网络的 isp.name 使用不带“中国”前缀的中文简称，CERNET 写作“教育网”，isp.id 保持不变，顶层 ASN 名称沿用原有数据源和英文回退名称。
- Worker 已启用自定义域名 https://ipset.9farm.com/ 。API 请求和示例使用这个域名。所有在线查询入口直接链接 https://zhengkai.github.io/ipset/ ，保留末尾斜杠。/web 只用于兼容旧链接。
- Pages 首次有效查询按地址族加载国家索引，并共享一个厂商索引。索引就绪前默认并行查询 Worker，只发送尚不能本地处理的有效 IP。实际请求地址见 web/index.html 的 data-worker 属性。页面不提供查询方式开关，索引可用后自动在浏览器内查询。
- 厂商归属只用可核实的权威数据。优先用厂商官方文件。路由信息仅用 RIPE NCC 的 RISwhois 原始快照和经 ARIN、APNIC 核实的 ASN，标明来源，不能推断具体产品。拒绝来源不明的第三方 IP 列表。
- 网络厂商冲突仍阻止发布。OpenAI 公布的请求出口可以与网络厂商重叠，保留 provider 和网络详情，另加 openai。由同组路由数据推断的厂商共用 plugins/ris。
- TODO.md 只留未完成的验收和操作，完成后移除。已验证事实和变更原因写入 think。
- country.mmdb 每条记录只保存 country.iso_code。网页按需用浏览器的 Intl.DisplayNames 显示英文名称。Go 构建目前只依赖标准库。
- Refresh 按实际内容变化部署。五份索引相同时沿用上次的索引时间。Pages 看完整网站文件，Worker 看索引、服务代码、配置和共享查询模块。手动勾选 redeploy 可以重试已启用的服务。
- 厂商列表使用与 provider.bin 相同的有效区间，在 data 和 pages 的 providers/ 提供单家 TXT 和全部 ZIP。新增厂商时同步更新网页底部的下载及官方来源链接，区分厂商自发列表与 RIS 路由。
- Pages 再次查询时保留上次结果、curl 和 JSON 的高度，加载中淡化结果并叠加提示，等新查询完成再替换，避免内容闪烁和页面跳动。
- 中国运营商和科研网使用 plugins/ris/china.go 中逐项核对过 APNIC 登记的 ASN。路由匹配结果与已消除冲突的 CN 登记区间取交集，写入独立的 isp 字段，与 provider 共存。TXT 文件名使用 isp.id。不能从路由来源推断实际位置或终端套餐。
- Pages 面向普通访客，文案简短说明查询、隐私和下载用途。部署平台、加载机制和数据处理细节留在 README，查询页保留 API 示例和官方来源链接。
- Pages 使用 localStorage 只保留最后一次成功的手动查询。打开页面先恢复模式、输入和结果，不自动重新发送这些 IP。清空时删除记录，失败、取消、全部无效的输入不覆盖记录。
- 每次打开 Pages 请求一次无参数 API，将访客公网 IP 放在「试一试」末尾。没有可恢复的查询时，直接使用同一响应填入地址并展示归属。自动展示不加载本地索引，输入框一旦触发 keydown 或 input，或用户切换模式，就停止本次自动填充。即使输入框仍为空，迟到的结果也只更新「试一试」按钮。单查和批量输入为空或全空白时禁用并灰显查询按钮。
- Pages 操作图标从 Tabler Icons 官方仓库选取 SVG，沿用 web/icons.svg 中的本地 symbol 和许可信息，图标跟随文字颜色。Worker 的 /web 和 /web/ 固定跳转到 https://zhengkai.github.io/ipset/ 。
- 全球 ASN 由 RIPE RIS 路由和 RIPE NCC 的 asn.txt 离线生成，Pages 和 Worker 共用 asn4.bin、asn6.bin。单一来源用顶层 asn 对象返回 number、name，多个用 asns 数组，未命中则省略。isp 仅包含 id 和 name，来源在 README 说明。网页从顶层读取运营商 ASN。厂商详情中的数字编号保留。
- 维护者将默认分支改为 data。data 固定保留三个提交，依次是原有空根提交、仅含 master 的 .github 目录的配置提交和最新数据快照。配置未变时只替换第三个提交，全部未变时不重写。定时和手动 Refresh 从默认分支触发，构建与 Worker 部署始终使用同一版 master 代码。读者可在干净的 data 工作区执行 git pull --rebase。pages 仍只有一个根提交。
- data 分支五份二进制索引放在 bin/，同名 JSON 数组放在根目录，每项 start、end 均包含在区间内。下载 JSON 只随 data 发布，Worker 从 bin/ 导入索引，Pages 继续在网站根目录提供原有 .bin 路径。仅下载 JSON 变化不触发这两项部署。
- data 分支根目录的 README.md 源文件在 master 的 data/README.md。修改下载路径或格式时同步更新，构建脚本随快照复制该文件，修改说明时复用已发布的 raw。
- 面向读者的克隆命令默认获取 data，保留 --single-branch，获取源码时才显式指定 master。Pages 顶部的 GitHub 链接指向仓库首页，保留 GitHub 字样，API 文档链接指向 master，数据下载入口指向仓库首页的下载说明。
- Worker 单查同时支持 `/ip=<地址>` 和 `/?ip=<地址>`，两者校验与响应一致。Pages 单查 curl 示例和 API 示例链接优先使用路径形式，IPv4、IPv6 均可在 Bash 和 zsh 中免引号使用。
- raw 分支优先保存可逐行比较的原文。上游 gzip 文件下载后解压，保留注释、顺序和换行。RIS 路由表保存为 ris/IPv4 和 ris/IPv6，读取旧快照时兼容 .gz，回退发布也要写出文本。
