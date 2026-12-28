# luci-app-nestingdns（研究 + 骨架，未真机验证）

把 NestingDNS 三层 DNS（AdGuard Home → MosDNS → SmartDNS）做成一个 OpenWrt LuCI 应用的路线研究与最小骨架。2026-12-28 核对上游 feed 现况后定版。

## 结论：编排层，不打包二进制

三条路线对比：

| 路线 | 做法 | 判断 |
|---|---|---|
| A. 编排层（本分支） | `luci-app-nestingdns` 只含 LuCI 页面 + UCI + procd init + NestingDNS 配置，依赖 feed 里的 `adguardhome`、`mosdns`、`smartdns` 三个二进制包 | **采用**。和 Docker 版同构：Docker 是把三个上游镜像拼起来，LuCI 版是把三个上游软件包拼起来。更新跟 feed 走，不自己维护 Go 构建 |
| B. 一体包 | 自己在 Makefile 里下载/编译三个二进制打进一个包 | 否决。架构相关、包体积大、和 feed 重复、每个上游更新都要跟 |
| C. 纯配置包 | 装现成的 luci-app-adguardhome / luci-app-mosdns / luci-app-smartdns，再贴 NestingDNS 配置 | 否决。三个面板三套 UCI，luci-app-mosdns 和 luci-app-smartdns 会用 UCI 生成配置覆盖手写配置，NestingDNS 的价值（一键套娃）就没了 |

## 依赖现况（2026-12-28 实查）

| 包 | 官方 OpenWrt | ImmortalWrt | 备注 |
|---|---|---|---|
| `adguardhome` | ✅ packages feed，1.0.3 | ✅ | 二进制 `/usr/bin/AdGuardHome`，自带 init（UCI 配置 `/etc/config/adguardhome`） |
| `smartdns` | ✅ packages feed，48.5 | ✅ | 二进制 `/usr/sbin/smartdns`，自带 init + UCI |
| `mosdns` | ❌ 官方 packages 没有 | ✅ ImmortalWrt packages，5.3.4 | 二进制 `/usr/bin/mosdns`，自带 init，postinst 默认 disable |
| `luci-app-adguardhome` / `luci-app-smartdns` | ✅ 官方 luci feed | ✅ | 本应用不用装，装了也别启用对应服务 |
| `luci-app-mosdns` | ❌ 官方 luci 没有 | ❌（第三方 sbwml） | 不依赖 |

**唯一的缺口是官方 OpenWrt 没有 mosdns。** 解法（2026-12-28 定）：三个包的定义全部自带在本仓库 `../packages/`（照 ImmortalWrt packages feed 原样 vendoring，来源和本地改动见 `../packages/README.md`），自己编译，官方 OpenWrt 和 ImmortalWrt 都能编，版本自己控制。维护成本是上游发版时手动同步三个目录。

## 结构

```
luci-app-nestingdns/
├── Makefile                  # LUCI_DEPENDS:=+adguardhome +mosdns +smartdns +curl +ca-bundle
├── htdocs/luci-static/resources/view/nestingdns/nestingdns.js   # LuCI JS 页面
└── root/
    ├── etc/config/nestingdns          # UCI: enabled / schedule / proxy_server
    ├── etc/init.d/nestingdns          # procd 三实例: smartdns/mosdns/adguardhome
    ├── etc/nestingdns/conf/           # Docker 版五份配置，路径已适配
    ├── etc/nestingdns/site/           # custom/hosts 空文件；分流规则首次启动下载
    ├── etc/uci-defaults/99-...        # chmod + cron 条目
    ├── usr/libexec/nestingdns-update  # 规则下载，变了才重启
    ├── usr/share/luci/menu.d/         # 服务菜单注册
    ├── usr/share/rpcd/acl.d/          # UCI/文件/exec 权限
    ├── usr/share/ucitrack/            # UCI 保存后重启服务
    └── lib/upgrade/keep.d/            # sysupgrade 保留 /etc/nestingdns
```

路径映射（Docker → OpenWrt）：`/nestingdns/etc` → `/etc/nestingdns`，`/nestingdns/work` → `/etc/nestingdns/work`（overlay 持久，SmartDNS 缓存/AdGuard 数据），`/nestingdns/log` → `/var/log/nestingdns`（tmpfs，不磨闪存）。

## 关键设计决定

- **一个 procd 服务管三个进程**，不用三个包各自的 init。原因：端口和配置是 NestingDNS 的（4053/5053/6053/7053/8053/3000）， stock init 会按各自 UCI 生成/读取另一套配置。代价：用户必须保持 stock 服务 disabled，页面和 README 都写明；mosdns 包 postinst 本来就默认 disable。
- **默认不启用**（UCI `enabled 0`）。装包不抢 DNS，用户在页面打开开关才启动。
- **不自动改 dnsmasq。** 接入方式二选一，手动做，避免装包就断网：
  - dnsmasq 转发：DHCP/DNS 里把上游设为 `127.0.0.1#4053` 并关闭 resolvfile。保留局域网主机名解析，AdGuard 看到的客户端都是 127.0.0.1。
  - DHCP 下发：DHCP option 6 下发路由器 IP、dnsmasq 只做 DHCP 不做 DNS（或 53 端口重定向到 4053）。AdGuard 能看到真实客户端 IP，局域网主机名要靠 AdGuard 的反向解析/重写补。
- **代理只暴露一个 UCI 项** `proxy_server`（如 `socks5://127.0.0.1:1081`），init 启动时 sed 进 smartdns.conf 的 gfw 组。其余配置不做 UCI 化——五份原生配置就是界面，LuCI 页只管开关/代理/定时/自定义名单/状态。把 AdGuard/MosDNS/SmartDNS 全部参数做成表单是 luci-app-mosdns 那条老路，维护不起。
- **分流规则不进包**，首次启动和 cron 每日由 `nestingdns-update` 下载（和 Docker 版一致），下载失败保留旧文件。
- **配置双份维护是已知代价**：`root/etc/nestingdns/conf/` 是 Docker 版 `nestingdns/default/conf/` 的路径适配副本。改配置要两边同步，或后续写个脚本从 Docker 版生成。先手动，量小。

## 编译与安装（未验证）

三个依赖包自带在 `../packages/`，编译方式和一键放入源码树的脚本见 `../packages/README.md`。简版：

```bash
# 在 ImmortalWrt/OpenWrt 源码树里
./scripts/feeds update packages luci
./scripts/feeds install luci-base golang
git clone -b luci https://github.com/217heidai/NestingDNS /tmp/nestingdns
sh /tmp/nestingdns/packages/install.sh "$PWD"
make menuconfig   # Network: adguardhome/mosdns/smartdns; LuCI -> Applications -> luci-app-nestingdns
make package/nestingdns/luci-app-nestingdns/compile V=s
# 产物 ipk/apk 拷到路由器安装，或直接编进固件
```

装完：LuCI → 服务 → NestingDNS，打开 Enable，保存应用；再按上面二选一接 dnsmasq；AdGuard 面板在 `:3000`（默认 root/password，**先改密码**）。

## 硬件门槛（推断，未实测）

AdGuard Home 和 MosDNS 都是 Go 二进制，两个加 SmartDNS，闪存占用量级几十 MB，运行时内存 AdGuard 查询日志/统计开着时也不小。适合 x86 软路由、ARM 大闪存机型或 extroot；16/32MB 闪存的低端路由器不适合，别硬塞。

## 待验证清单（真机/编译环境）

1. ImmortalWrt 源码树里实际编译出包，依赖解析无冲突。
2. 三个二进制路径和启动参数与 feed 现行版本一致（smartdns `-f -x`、mosdns `start -c -d`、AdGuardHome `--no-check-update -c -w` 均沿用 Docker 版参数）。
3. procd 三实例启停、respawn、UCI 保存触发重启（ucitrack）。
4. LuCI 页面状态显示、自定义名单读写、更新按钮的 ACL 是否够用。
5. 与 dnsmasq 两种接入方式下局域网解析、AdGuard 客户端识别。
6. sysupgrade 后 `/etc/nestingdns` 保留、cron 条目不重复。
7. SmartDNS UI 插件：自带 smartdns 包的 `smartdns-ui` 子包提供 `/usr/lib/smartdns_ui.so` 和 `/usr/share/smartdns/wwwroot`，与配置里注释的 plugin 路径已对齐；默认不选该子包，面板不开。

## 跳过 / 风险

- 跳过：i18n po 文件（页面英文字符串 + 后续补 zh_Hans）、AdGuard/MosDNS/SmartDNS 参数表单化、自动 dnsmasq 接管、CI 自动编译出包。
- 风险：骨架未编译未真机跑，Makefile 的 `include $(TOPDIR)/feeds/luci/luci.mk` 写法适用于把包放在源码树 `package/` 下；若作为 feed 发布，路径要改 `../../luci.mk` 形式并在 feed 里放对位置。
