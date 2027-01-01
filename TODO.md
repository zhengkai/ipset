# 维护者首次上线清单

访客直接打开 [IP 归属查询](https://zhengkai.github.io/ipset/)。以下配置仅由仓库维护者操作一次。

## 1. 首次生成数据

- [x] 已验证 master 推送能触发 Refresh 并写入 raw、data、pages。若调整分支保护，请保留工作流对三个输出分支的写入和重写权限。
- [x] 2027-01-01 已确认首份正式数据发布。用 raw 的五份登记原文及三家厂商快照重建的[统计清单](https://github.com/zhengkai/ipset/blob/data/manifest.json)、分国文本、索引和 country.mmdb 与 data 分支逐文件一致。

## 2. GitHub Pages

- [x] 已创建 [pages 分支](https://github.com/zhengkai/ipset/tree/pages)，根目录包含静态网页、三份索引、清单及 .nojekyll，始终只保留一个提交。
- [ ] 在 [Settings → Pages](https://github.com/zhengkai/ipset/settings/pages) 选择 **Deploy from a branch → pages → / (root) → Save**。若已使用 GitHub Actions 发布来源，也可保留现状，工作流会从 pages 分支取文件。
- [x] 已验证 Pages 自动发布。2027-01-01 推送网页改动后，工作流生成单提交分支，公网首页和全部静态文件均与该分支一致。保留默认设置或 `ENABLE_PAGES=true` 即可，工作流已声明所需权限。
- [ ] 打开部署结果里的网址，默认是 https://zhengkai.github.io/ipset/ 。在桌面和手机检查单个及批量查询，测试 IPv4、IPv6、内网地址和错误输入。也请检查「仅本地查询」选项和服务商详情在窄屏下的显示。

## 3. Cloudflare Workers

- [x] 已启用 workers.dev，服务名 ipset。公开地址为 [ipset.x01.workers.dev](https://ipset.x01.workers.dev/?ip=8.8.8.8)。
- [x] 已配置 GitHub Actions Secrets 中的 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN`。轮换令牌时参考 [Cloudflare 官方指南](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)，限定目标账号，不将凭据写入仓库。
- [x] `ENABLE_WORKER=true` 已生效。2027-01-01 验证 [Refresh 自动部署](https://github.com/zhengkai/ipset/actions/runs/53129278711) 和以下请求，批量查询测试包含 100 个 IP。

```bash
base=https://ipset.x01.workers.dev
curl -fsS "$base/?ip=8.8.8.8"
curl -fsS "$base/" -d '{"ips":["18.192.0.1","34.143.128.1","104.16.0.1"]}' -H 'Content-Type: application/json'
curl -fsS "$base/?ip=2001:4860:4860::8888&format=text"
curl -fsS "$base/?ip=127.0.0.1&format=text"  # XX
curl -fsS "$base/"                            # 当前访问地址
curl -i "$base/?ip=invalid"                   # HTTP 400
```

- [ ] 在 Worker 控制台核对 CPU 用时和请求量，按实际需要绑定自定义域名。关闭 Worker 开关只停止后续部署，不会撤销已部署服务。

## 4. 切换旧项目

- [ ] 至少观察一次定时刷新，对比分国 CIDR、MMDB 和 API 的典型样本，再把依赖旧 dist 的客户端指向新 data。确认迁移完成后再停用 ip-range 的定时任务。
