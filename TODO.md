# 维护者首次上线清单

访客直接打开 [IP 归属查询](https://zhengkai.github.io/ipset/)。以下配置仅由仓库维护者操作一次。

## 1. 首次生成数据

- [ ] 在 GitHub 确认默认分支是 master，允许 Actions 运行。Refresh 需要 contents: write。若有分支规则，确保工作流可以创建和重写 raw、data，保留 master 的保护措施。
- [ ] 网站首次推送或每日定时更新会自动生成数据。查看 [Refresh](https://github.com/zhengkai/ipset/actions/workflows/refresh.yml) 的运行结果，检查五份原文、[统计清单](https://github.com/zhengkai/ipset/blob/data/manifest.json)、分国文本和 country.mmdb。

## 2. GitHub Pages

- [ ] [Settings → Pages](https://github.com/zhengkai/ipset/settings/pages) 的 Source 选择 GitHub Actions。
- [ ] 下一次定时更新或网页改动推送将自动检测 Pages 配置并部署，无需额外变量。若之前设过 `ENABLE_PAGES=false`，请删除该变量。需要立即上线时，维护者可手动触发 Refresh。
- [ ] 打开部署结果里的网址，默认是 https://zhengkai.github.io/ipset/ 。在桌面和手机检查单个及批量查询，测试 IPv4、IPv6、内网地址和错误输入。页面无须配置 Worker 域名。

## 3. Cloudflare Workers

- [ ] 在 Cloudflare 账号启用 workers.dev 子域，确认 `wrangler.toml` 中的服务名 ipset 可用。若已有同名服务且不希望覆盖，先修改 name。首次部署会创建 Worker。
- [ ] 按 [Cloudflare 官方指南](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) 创建限目标账号的 Workers Scripts 编辑令牌。在 [GitHub Actions Secrets](https://github.com/zhengkai/ipset/settings/secrets/actions) 添加 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN`，勿写入仓库。
- [ ] 在 Actions 的 Variables 添加 `ENABLE_WORKER=true`，数据更新后自动部署。记录部署输出的真实地址，替换下方示例中的 YOUR_SUBDOMAIN，验证接口。

```bash
base=https://ipset.YOUR_SUBDOMAIN.workers.dev
curl -fsS "$base/?ip=8.8.8.8"
curl -fsS "$base/?ip=2001:4860:4860::8888&format=text"
curl -fsS "$base/?ip=127.0.0.1&format=text"  # XX
curl -fsS "$base/"                            # 当前访问地址
curl -i "$base/?ip=invalid"                   # HTTP 400
```

- [ ] 在 Worker 控制台核对 CPU 用时和请求量，按实际需要绑定自定义域名。两个开关各自独立，关闭只停止后续部署，不会撤销已部署服务。

## 4. 切换旧项目

- [ ] 至少观察一次定时刷新，对比分国 CIDR、MMDB 和 API 的典型样本，再把依赖旧 dist 的客户端指向新 data。确认迁移完成后再停用 ip-range 的定时任务。
