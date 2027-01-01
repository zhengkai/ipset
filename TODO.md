# 待验收与迁移

- [ ] 在桌面和手机打开[查询页](https://zhengkai.github.io/ipset/)，检查单查、批量和「仅本地查询」的交互，确认窄屏能看清服务商及多条服务标签。
- [ ] 在 Cloudflare 控制台核对 ipset 的 CPU 用时和请求量，确认实际用量在免费额度内。
- [ ] 确认 [Refresh](https://github.com/zhengkai/ipset/actions/workflows/refresh.yml) 至少成功定时运行一次，核对当日分国 CIDR、MMDB 和 API 样本。
- [ ] 将依赖旧 dist 的客户端切换到 [data 分支](https://github.com/zhengkai/ipset/tree/data)。确认全部迁移后，停用 ip-range 定时任务。
