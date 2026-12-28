# packages/ — 三个上游软件的自编译包

`luci-app-nestingdns` 依赖的三个二进制不再从 feed 装，包定义直接放在本仓库，自己编译。来源是 ImmortalWrt 的 packages feed（2026-12-28 核对，commit `2ae29a3b`，2026-12-23）：

| 包 | 版本 | 上游源码 | 编译方式 | 本地改动 |
|---|---|---|---|---|
| `adguardhome` | 1.0.3-1 | AdguardTeam/AdGuardHome v1.0.3 tarball + 官方 frontend tarball | Go（`golang/host`，`GO_PKG` 构建，frontend 解包进源码树） | 仅 golang include 改绝对路径 |
| `mosdns` | 5.3.4-1 | IrineSistiana/mosdns v5.3.4 tarball | Go（`golang/host`） | 仅 golang include 改绝对路径 |
| `smartdns` | 48.5-2 | pymumu/smartdns Release48.5 tarball | C（`src/` 下 make，依赖 libopenssl） | 无。`smartdns-ui` 子包可选，要 node+rust 编 dashboard，默认不选 |

每个 Makefile 头部都标注了来源和本地改动。同步上游新版的方法：去 immortalwrt/packages 对应 `net/<pkg>/` 目录整目录覆盖回来，再把 golang include 路径改回绝对路径（adguardhome/mosdns 两处），版本号和 `PKG_HASH` 随上游走，不要手改 hash。

## 为什么自带

- 官方 OpenWrt packages feed 没有 mosdns，自带后官方 OpenWrt 和 ImmortalWrt 都能编。
- 三个版本和 Docker 版对齐由自己控制，不受 feed 更新节奏影响。当前 AdGuard Home 1.0.3 与 Docker 版一致。
- 代价：上游发新版要手动同步这三个目录（见上），Go 工具链仍来自 feed 的 `lang/golang`，smartdns-ui 若选还要 feed 的 node/rust。

## 编译

在 ImmortalWrt 或 OpenWrt 源码树里：

```bash
# 1. 准备源码树（已有则跳过 feeds 两步）
./scripts/feeds update packages luci
./scripts/feeds install luci-base golang

# 2. 把本仓库 luci 分支的包放进源码树，并去掉 feed 里的同名包避免重复
git clone -b luci https://github.com/217heidai/NestingDNS /tmp/nestingdns
sh /tmp/nestingdns/packages/install.sh "$PWD"

# 3. 选包并编译
make menuconfig
#   Network -> adguardhome, mosdns, smartdns
#   LuCI -> Applications -> luci-app-nestingdns
make package/nestingdns/adguardhome/compile V=s
make package/nestingdns/mosdns/compile V=s
make package/nestingdns/smartdns/compile V=s
make package/nestingdns/luci-app-nestingdns/compile V=s
# 产物在 bin/packages/<arch>/nestingdns/ 下，ipk 或 apk 随源码树版本
```

也可以把四个包直接编进固件（menuconfig 里选 `*`），或只编 ipk/apk 拷到路由器装。装完的启用和 dnsmasq 接入见 `../luci-app-nestingdns/README.md`。

注意：`install.sh` 会删掉源码树里 `package/feeds/packages/{adguardhome,mosdns,smartdns}` 的 feed 软链（如果存在），因为同名包只能有一份；它不删 feed 本身，`./scripts/feeds install` 重跑会恢复软链，届时要重新跑 install.sh。

## 未验证

骨架阶段：三个 Makefile 是上游原样（除标注改动），但在本仓库的目录布局下**尚未实际编译过**。首次编译重点看：golang include 绝对路径、smartdns 的 rust include（`$(INCLUDE_DIR)/rust-*.mk`，不选 smartdns-ui 时是否仍要求 rust 工具链在 feed 里）、产物包名和依赖解析。
