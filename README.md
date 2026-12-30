# NestingDNS LuCI feed

OpenWrt feed：AdGuard Home → MosDNS → SmartDNS 三层 DNS 的 LuCI 应用及三个二进制包。Docker 版在 `main` 分支，本分支只含 LuCI 应用相关内容，可被 OpenWrt/ImmortalWrt 源码树直接引用编译。

## 包

| 包 | 版本 | 说明 |
|---|---|---|
| `luci-app-nestingdns` | — | LuCI 页面 + UCI + procd 编排 + NestingDNS 配置，含中文语言包 |
| `adguardhome` | 1.0.3 | vendoring 自 ImmortalWrt packages |
| `mosdns` | 5.3.4 | vendoring 自 ImmortalWrt packages（官方 OpenWrt 无此包） |
| `smartdns` | 48.5 | vendoring 自 ImmortalWrt packages |

## 引用编译

在 OpenWrt/ImmortalWrt 源码树里：

```bash
echo "src-git nestingdns https://github.com/217heidai/NestingDNS.git;luci" >> feeds.conf.default
./scripts/feeds update nestingdns
./scripts/feeds install -p nestingdns luci-app-nestingdns
make menuconfig   # LuCI -> Applications -> luci-app-nestingdns
make package/feeds/nestingdns/luci-app-nestingdns/compile V=s
```

依赖（luci-base、curl、ca-bundle、zoneinfo-asia、golang 等）由 feeds 正常解析；`luci-app-nestingdns` 自动拉起同 feed 的三个二进制包。也可以直接编进固件（menuconfig 里选 `*`）。

本地已克隆时可用 `src-link nestingdns /path/to/NestingDNS`（切到 `luci` 分支）。

## CI / Release

`.github/workflows/build-luci.yml` 用 ImmortalWrt SDK 以 feed 方式消费本仓库，六组合出包：24.10（ipk）/ 25.12（apk）× x86_64 / aarch64_cortex-a53 / aarch64_generic，每组合 5 个包，并发布到日期 tag 的 Release。

## 使用

见 [luci-app-nestingdns/README.md](luci-app-nestingdns/README.md)：安装、接管系统 DNS、域名追踪、日志、验收状态。
