# luci-app-nestingdns

把 NestingDNS 三层 DNS（AdGuard Home → MosDNS → SmartDNS）做成 OpenWrt LuCI 应用。2026-12-29 已在 ImmortalWrt 25.12.2（aarch64_generic）真机验证，CI 六组合出包。

## 架构：编排层

`luci-app-nestingdns` 只含 LuCI 页面 + UCI + procd init + NestingDNS 配置，三个二进制来自本仓库 `../packages/` 自带编译（照 ImmortalWrt packages feed 原样 vendoring，来源见 `../packages/README.md`）：

| 包 | 版本 | 二进制 |
|---|---|---|
| `adguardhome` | 1.0.3 | `/usr/bin/AdGuardHome` |
| `mosdns` | 5.3.4 | `/usr/bin/mosdns` |
| `smartdns` | 48.5 | `/usr/sbin/smartdns` |

一个 procd 服务管三个进程（端口 4053/5053/6053/7053/8053，AdGuard 面板 3000），stock 的 adguardhome/mosdns/smartdns 服务保持 disabled。开启顺序 SmartDNS → MosDNS → AdGuard Home；关闭/重启 procd 并发 SIGTERM，`term_timeout 10` 兜底。

## CI 出包

`.github/workflows/build-luci.yml`：ImmortalWrt 24.10（ipk）/ 25.12（apk）× x86_64 / aarch64_cortex-a53 / aarch64_generic 六组合，每组合 5 个包（三个二进制 + luci-app + 中文语言包）。push 到 `luci` 分支改动 `packages/`、`luci-app-nestingdns/` 或 workflow 时自动触发。

## 安装

从 Actions artifact 下载对应版本/架构的包，拷到路由器：

```bash
# 25.12 (apk)
apk add --allow-untrusted ./*.apk
# 24.10 (ipk)
opkg install ./*.ipk
```

默认不启用（UCI `enabled 0`），装包不抢 DNS。LuCI → 服务 → NestingDNS 打开启用。

## 功能

- **状态条**：三节点运行状态/PID、运行数、dnsmasq 上游，5 秒轮询
- **设置**：启用、接管系统 DNS、gfw 组代理（`socks5://host:port`）、规则更新定时（cron）、立即更新规则
- **接管系统 DNS**（可选）：dnsmasq 上游改为 `127.0.0.1#4053`，关闭 PassWall DNS 重定向/chinadns-ng，SmartDNS 按组填 PassWall 的 `psw_chn`/`psw_gfw` nftset 维持流量分流；关闭时恢复备份的原设置。PassWall 的流量分流（节点/黑白名单/shunt）不受影响，被替代的只是它重复的 DNS 判定层
- **自定义规则**：direct_custom / proxy_custom / hosts 三个名单，页面编辑，重启生效
- **域名追踪**：一个域名在 AdGuard querylog、MosDNS、SmartDNS audit 三段日志串联（按域名+时间关联，无共同请求 ID；缓存命中无下游记录）
- **日志**：三应用日志切换查看，倒序（最新在前），本地时间（依赖 `zoneinfo-asia`，已声明）
- **中文界面**：`luci-i18n-nestingdns-zh-cn`

分流规则不进包：首次启动和 cron 每日由 `nestingdns-update` 经 gh-proxy.com 下载 RoutingRules，单实例锁防并发，下载失败保留旧文件，内容变化才重启重拉。

## 结构

```
luci-app-nestingdns/
├── Makefile                  # LUCI_DEPENDS: adguardhome/mosdns/smartdns/curl/ca-bundle/zoneinfo-asia
├── htdocs/.../nestingdns.js  # LuCI JS 页面（三 tab: 设置/自定义规则/状态与日志）
├── po/zh_Hans/               # 中文翻译
└── root/
    ├── etc/config/nestingdns          # UCI: enabled/takeover/proxy_server/schedule
    ├── etc/init.d/nestingdns          # procd 三实例
    ├── etc/nestingdns/conf/           # 五份配置（Docker 版路径适配副本，改配置两边同步）
    ├── etc/nestingdns/site/           # custom/hosts；分流规则下载到此
    ├── etc/uci-defaults/              # chmod + cron + rpcd 重启（后台）
    ├── usr/libexec/nestingdns-update  # 规则下载
    ├── usr/libexec/nestingdns-trace   # 域名追踪
    ├── usr/libexec/nestingdns-takeover# 系统 DNS 接管/恢复
    └── usr/share/{luci/menu.d,rpcd/acl.d,ucitrack}/ + lib/upgrade/keep.d/
```

路径映射（Docker → OpenWrt）：`/nestingdns/etc` → `/etc/nestingdns`，work → `/etc/nestingdns/work`（overlay 持久），log → `/var/log/nestingdns`（tmpfs）。

## 已验证（2026-12-29 真机，28 项验收全过）

五端口解析、国内直连/gfw 代理出口、广告拦截（0.0.0.0）、nftset 填充、域名追踪三段、日志本地时间、中文页面、规则更新（无变化不重启）、重启不卡锁、PassWall 分流正常。

## 未验证 / 风险

- sysupgrade 后 `/etc/nestingdns` 保留（keep.d 已写，未实测）
- 关启用回退接管全流程（回退逻辑已写，完整往返未测）
- 硬件门槛：三二进制几十 MB，适合 x86 软路由/ARM 大闪存/extroot，16/32MB 闪存不适合
- AdGuard 面板默认 root/password，**先改密码**
- 配置双份维护：`root/etc/nestingdns/conf/` 与 Docker 版手动同步
