# IPSet 数据下载

[在线查询](https://zhengkai.github.io/ipset/) · [API 文档](https://github.com/zhengkai/ipset/blob/master/README.md#worker-api) · [API 示例](https://ipset.9farm.com/?ip=101.6.6.6) · [源码与构建说明](https://github.com/zhengkai/ipset/tree/master) · [原始数据](https://github.com/zhengkai/ipset/tree/raw)

默认分支 `data` 提供可直接使用的 IP 数据，每天自动检查更新。[manifest.json](./manifest.json) 中的 `updated` 表示查询索引最后一次变化的时间（UTC）。国家或地区代码表示 IP 地址的登记地，实际使用地可能不同。

## 按用途下载

| 用途 | 文件 | 内容 |
| --- | --- | --- |
| 单个国家或地区 | [IPv4 目录](./ipv4/) · [IPv6 目录](./ipv6/) | 文件名为小写国家或地区代码，每行一个 CIDR。例如 [cn.txt（IPv4）](https://raw.githubusercontent.com/zhengkai/ipset/data/ipv4/cn.txt) 和 [cn.txt（IPv6）](https://raw.githubusercontent.com/zhengkai/ipset/data/ipv6/cn.txt) |
| 全部国家或地区 | [ipv4.json](https://raw.githubusercontent.com/zhengkai/ipset/data/ipv4.json) · [ipv6.json](https://raw.githubusercontent.com/zhengkai/ipset/data/ipv6.json) | 地址区间及两位代码 `country` |
| MaxMind DB 查询 | [country.mmdb](https://raw.githubusercontent.com/zhengkai/ipset/data/country.mmdb) | 仅含 `country.iso_code` |
| 路由来源 | [asn4.json](https://raw.githubusercontent.com/zhengkai/ipset/data/asn4.json) · [asn6.json](https://raw.githubusercontent.com/zhengkai/ipset/data/asn6.json) | ASN 编号和名称。单个来源用 `asn`，多个来源用 `asns` 数组 |
| 厂商和中国运营商 | [provider.json](https://raw.githubusercontent.com/zhengkai/ipset/data/provider.json) | IPv4 在前，IPv6 在后。含厂商、区域、服务或运营商等可用信息 |
| 按厂商或运营商下载 | [TXT 目录](./providers/) · [全部下载 ZIP](https://raw.githubusercontent.com/zhengkai/ipset/data/providers/ipset-providers.zip) | 每行一个 CIDR。可在[下载页](https://zhengkai.github.io/ipset/#providers)查看各家来源 |
| 本地二分查询 | [bin/](./bin/) | 与五份 JSON 同名的二进制索引，见[格式说明](https://github.com/zhengkai/ipset/blob/master/README.md#二进制格式)和 [JavaScript 读取示例](https://github.com/zhengkai/ipset/blob/master/web/ip.mjs) |

## 读取 JSON

五份区间文件都是 JSON 数组，按 IP 地址数值升序排列。每条记录的 `start` 和 `end` 都包含在区间内。下面是 `ipv4.json` 的前两条记录。

```json
[
  {"start":"1.0.0.0","end":"1.0.0.255","country":"AU"},
  {"start":"1.0.1.0","end":"1.0.3.255","country":"CN"}
]
```

查询时先按地址族选择数据，再按 IP 数值查找区间。没有匹配的地址会留空，不能沿用前一个区间的结果。国家、ASN 和厂商的区间边界各不相同，需要分别匹配。

## 下载和更新

下面的命令只下载中国 IPv4 网段和教育网网段。

```bash
base=https://raw.githubusercontent.com/zhengkai/ipset/data
curl -fSL "$base/ipv4/cn.txt" -o cn-ipv4.txt
curl -fSL "$base/providers/cernet.txt" -o cernet.txt
```

需要整套数据时，克隆默认分支即可。`--single-branch` 可以省去源码和原始数据等其他分支的下载。

```bash
git clone --single-branch https://github.com/zhengkai/ipset.git ipset-data
```

后续更新前，请确保工作区干净。

```bash
git -C ipset-data pull --rebase
```

分支保留三个提交，依次是固定的空根提交、仅含 `.github` 的配置提交和最新数据快照。日常更新只替换第三个提交。请将自己的修改和历史备份放在其他目录。

国家或地区数据来自五家区域互联网注册机构，路由来自 RIPE RIS，ASN 名称主要来自 RIPE NCC。使用或分发前请查看[数据来源及说明](https://github.com/zhengkai/ipset/blob/master/README.md#数据)和各来源的使用条款。
