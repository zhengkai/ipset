# 首次上线

## 1. 发布代码

- [ ] 如果改动仍在工作区，在有 Git 写权限和网络的环境提交到 master 并推送。已发布则跳过。当前隔离环境的 .git 只读，另有本地提交包 tmp/ipset.bundle 可用 `git bundle verify tmp/ipset.bundle` 核验。直接提交工作区时执行以下命令。

```bash
git add -- .github .gitignore AGENTS.md README.md TODO.md cmd go.mod go.sum scripts test think web worker wrangler.toml
git diff --cached --check
git commit -m "feat: 构建 RIR 地址库、Pages 本地查询和 Worker API"
git push origin master
```

- [ ] 在 GitHub 确认默认分支是 master，允许 Actions 运行。Refresh 需要 contents: write。若有分支规则，确保工作流可以创建和重写 raw、data，保留 master 的保护措施。
- [ ] 在 [Actions → Refresh](https://github.com/zhengkai/ipset/actions/workflows/refresh.yml) 选择 Run workflow，使用 master。第一次先不设置部署开关。检查五份原文、[统计清单](https://github.com/zhengkai/ipset/blob/data/manifest.json)、分国文本和 country.mmdb。数据分支自动创建，无需手动准备。

## 2. GitHub Pages

- [ ] [Settings → Pages](https://github.com/zhengkai/ipset/settings/pages) 的 Source 选择 GitHub Actions。
- [ ] 在 [Actions 的 Variables](https://github.com/zhengkai/ipset/settings/variables/actions) 新增仓库变量 `ENABLE_PAGES=true`。重新运行一次 Refresh，或与 Worker 一起启用后再运行。
- [ ] 打开部署结果里的网址，默认是 https://zhengkai.github.io/ipset/ 。在桌面和手机检查单个及批量查询，测试 IPv4、IPv6、内网地址和错误输入。页面无须配置 Worker 域名。

## 3. Cloudflare Workers

- [ ] 在 Cloudflare 账号启用 workers.dev 子域，确认 `wrangler.toml` 中的服务名 ipset 可用。若已有同名服务且不希望覆盖，先修改 name。首次部署会创建 Worker。
- [ ] 按 [Cloudflare 官方指南](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) 创建限目标账号的 Workers Scripts 编辑令牌。在 [GitHub Actions Secrets](https://github.com/zhengkai/ipset/settings/secrets/actions) 添加 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN`，勿写入仓库。
- [ ] 在 Actions 的 Variables 添加 `ENABLE_WORKER=true`，重新运行 Refresh。记录部署输出的真实地址，替换下方示例中的 YOUR_SUBDOMAIN，验证接口。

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
