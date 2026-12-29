# NestingDNS LuCI UX 设计稿

状态：设计稿，未实现。实现时以本文为准，偏离需先改本文。
依据：ui-ux-pro-max（network admin dashboard，density 8 / variance 3 / motion 2）
检索方向 + LuCI 原生组件约束。2026-12-29 与 hei 确认方向后整理。

## 1. 设计原则

1. **状态先于设置**：打开页面第一眼回答「在跑吗、链路通吗」，再给表单。
2. **跟随 LuCI，不自绘主题**：全部用 LuCI form 组件（`form.Map` /
   `form.TabbedSection` / `form.DummyValue` 等），不引入外部 CSS、字体、
   图标库；Bootstrap / Argon 等主题明暗模式自动适配。
3. **后果写在动作旁**：危险或延迟生效的动作在字段说明里写清后果，
   不假装即时生效，不静默失败。
4. **错误就地显示**：格式校验在字段下红字提示，不等提交才弹通知。
5. **不只靠颜色传达状态**：状态点之外必有文字（运行中 3/3 / 已停止）。
6. **最小暴露面**：只暴露 enable / proxy / schedule / 自定义名单 /
   状态 / 立即更新；三份服务配置不进页面（改配置走文件，避免页面
   成为第二配置源）。

## 2. 页面结构（单页）

菜单位置：`admin/services/nestingdns`（现有 menu.d 不变）。

```
┌ NestingDNS ─────────────────────────────────────────────┐
│ AdGuard Home → MosDNS → SmartDNS 三层分流 · 面板 :3000   │
│                                                          │
│ [● AdGuard Home] → [● MosDNS] → [● SmartDNS]   链路状态区 │
│  DNS :4053 面板:3000  分流 :5053   国内:7053 gfw:8053 海外:6053 │
│                                                          │
│ 运行中 3/3 │ 规则更新 04:00 每日·上次成功 │ 上游 127.0.0.1#4053 │
│                                                          │
│ [设置] [自定义规则] [状态与日志]                            │
│ ... Tab 内容 ...                                          │
│ [重置] [保存并应用]                                       │
└──────────────────────────────────────────────────────────┘
```

### 2.1 顶部状态区（常驻，不进 Tab）

- 链路图：三个节点横排，箭头连接；节点含状态点 + 名称 + 端口。
  - 绿点 = procd instance running
  - 灰点 = 未运行（服务未启用或已停止）
  - 红点 = 已启用但 instance 不在运行（异常退出），节点下加一行
    「异常退出，见状态与日志」
- KPI 条三格：
  - 服务状态：`运行中 x/3`（x 为 running instance 数）
  - 规则更新：计划表达式的人话摘要（如「每日 04:00」）+ 上次结果
    （成功时间 / 失败 / 未知；数据来源见 §4，未实现前显示「—」）
  - 接入指向：`127.0.0.1#4053`（dnsmasq 上游应填值，可复制）
- 刷新：每 5 秒轮询 ubus `service list nestingdns`，只更新状态区
  DOM，不整页刷新；页面不可见时暂停轮询（`document.hidden`）。
- 首次加载显示「加载中…」占位，不闪烁成「未运行」。

### 2.2 Tab 一：设置

| 字段 | 组件 | 校验 / 说明 |
|---|---|---|
| 启用 NestingDNS | Flag | 说明：「关闭后三进程停止；dnsmasq 上游需改回原值，否则全网 DNS 中断」 |
| gfw 组代理 | Value | 格式 `socks5://host:port` 或留空直连；非法格式字段下红字；说明：「保存后重启生效，写入 smartdns.conf」 |
| 规则更新计划 | Value | cron 五段校验；说明：「默认每日 04:00；改后需重装 cron 条目生效」（现状如此，实现时若能自动重装则改说明） |
| 立即更新分流规则 | Button | 点击后按钮禁用 + 文案变「更新中…」；完成走 LuCI 通知：成功「规则更新完成」，失败显示脚本 stderr 摘要；说明：「下载 RoutingRules，失败保留旧规则」 |

- Tab 底部警告条（LuCI `alert-message warning` 样式）：
  「原厂 adguardhome / mosdns / smartdns 服务保持禁用，避免端口冲突。
  接入方式：dnsmasq 上游填 127.0.0.1#4053，或 DHCP 直接下发本机为 DNS。」
- 保存走 LuCI 标准「保存并应用」，ucitrack 触发 procd reload（现有机制）。

### 2.3 Tab 二：自定义规则

三个 TextValue，顺序：自定义直连域名 / 自定义代理域名 / 自定义 hosts。

- 每域标题旁显示当前行数（非空非注释行），如「直连域名（12 条）」。
- 说明统一：「一行一条，`#` 开头为注释。保存后重启生效。」
- hosts 域额外示例：`192.168.1.10 nas.lan`。
- 域内格式不做强校验（域名语法宽松），但保存时做两项弱检查并警告
  （不阻断）：同一域名同时出现在直连与代理名单；hosts 行不是
  `IP 域名` 形式。警告列在对应域下方。
- Tab 底部按钮「保存并重启服务」：保存三文件后调 procd restart，
  完成后通知结果；与顶部「保存并应用」并存，前者针对名单即时生效。

### 2.4 Tab 三：状态与日志

- 进程表：名称 / 状态 / PID / 运行时长 / 监听端口。
  数据：ubus `service list`（pid、running）+ 端口为固定值展示。
- AdGuard 面板按钮：「打开 AdGuard Home 面板」→ 新窗口
  `http://<当前 host>:3000`。
- 服务操作：重启服务按钮（procd restart），点击需二次确认
  （LuCI confirm 弹窗），文案说明重启期间 DNS 短暂中断。
- 日志：三个应用各有日志文件，日志区顶部用分段选择器切换，
  默认显示 MosDNS（分流中枢，排障最常看）：
  - MosDNS：`/var/log/nestingdns/mosdns.log`（mosdns.yaml log.file）
  - SmartDNS：`/var/log/nestingdns/smartdns.log`（smartdns.conf log-file）
  - AdGuard Home：运行日志走 stderr → procd/syslog，无独立文件；
    页面显示 syslog 中 AdGuardHome 相关行（logread 过滤），
    或实现时给 procd instance 加 stdout/stderr 落文件再读。
    查询日志（querylog，dir_path 同目录）不在此显示，看 AdGuard 面板。
  - SmartDNS audit 日志（smartdns-audit.log）不显示，属查询审计，
    量大且与 AdGuard 查询日志重叠。
  只读等宽文本域显示所选日志尾部 100 行，带「刷新」按钮和
  「自动刷新」开关（默认关，开后 5 秒刷新并保持滚到底部）；
  文件不存在时显示「暂无日志（服务未启用或 tmpfs 重启后清空）」。
- 域名追踪（日志区上方搜索框）：输入域名，一次检索三处记录，
  按时间合并成一条链路时间线，回答「这个域名走了哪条路」：
  - AdGuard Home：querylog（JSON 文件）——客户端 IP、查询类型、
    是否被过滤规则拦截、返回结果、耗时
  - MosDNS：mosdns.log 中 query_summary 行——命中哪组
    （mainland / gfw / overseas / direct / proxy 自定义）、上游
  - SmartDNS：smartdns-audit.log——哪组端口收到、应答 IP、耗时
  呈现：三段链路卡片（同顶部链路图顺序），每段列该域名最近 N 条
  记录；某段无记录时明确标注原因候选（被 AdGuard 拦截 / 缓存命中
  未下钻 / 名单直连未进该组），不留空白让人猜。
  局限（页面注明）：三应用无共同请求 ID，串联靠「域名 + 时间窗」
  启发式对齐，同一域名高频查询时可能错配到相邻请求；缓存命中时
  下游本就无记录。精确到单请求需改配置开 debug 或加 MosDNS API，
  不在本设计范围。
  实现：后端一个只读脚本（如 `/usr/libexec/nestingdns-trace <domain>`）
  grep 三处并输出 JSON，页面渲染；ACL 只放行该脚本 + 域名参数校验
  （只允许域名格式，防注入）。

## 3. 交互与反馈

- 所有异步动作（更新规则、重启、保存并重启）都有进行中状态，
  按钮禁用防重复点击，结果必有通知，失败通知含原因摘要。
- 校验失败阻止保存并定位到字段（LuCI form 原生行为）。
- 状态轮询失败（ubus 无响应）时状态区显示「状态获取失败」，
  不保留旧绿点假装正常。
- 动效：无自定义动画；Tab 切换、通知用 LuCI 原生过渡。
- 键盘：Tab 与字段可键盘到达，焦点环不移除（LuCI 原生）。

## 4. 数据来源（实现清单）

| 数据 | 来源 | 现状 |
|---|---|---|
| instance 运行状态 / PID | ubus `service list nestingdns` | 已用（仅一行文字） |
| 启用 / 代理 / 计划 | UCI `nestingdns.main` | 已有 |
| 自定义名单 | `/etc/nestingdns/site/*.txt` | 已有 |
| 立即更新 | exec `/usr/libexec/nestingdns-update` | 已有，无 loading/失败反馈 |
| 上次更新结果 | 待定：更新脚本写状态文件（如 `/var/log/nestingdns/update.status`） | 未实现，KPI 先显示「—」 |
| 日志尾部 | mosdns.log / smartdns.log 直读；AdGuard 走 syslog 过滤或 procd 落文件 | 未实现 |
| 重启服务 | ubus / exec `/etc/init.d/nestingdns restart` | 未实现，需 ACL 放行 |
| 运行时长 | ubus instance 数据或 /proc/<pid> | 未实现 |

ACL（rpcd）需同步扩：日志读、restart exec、状态文件读；
只给本页面需要的最小权限。

## 5. 响应式与无障碍

- 链路图节点 flex 换行，窄屏纵向堆叠，箭头方向随之向下或隐藏。
- Tab 窄屏横向滚动（LuCI 原生行为）。
- 触控目标 ≥ 44px（按钮、开关、Tab）。
- 状态点带 `aria-label`（如「AdGuard Home 运行中」），KPI 文字可读。
- 对比度跟随主题，不自设颜色；状态色仅绿/灰/红三色且配文字。

## 6. 与现状的差距（实现工作量）

现状 `nestingdns.js`：单 Section 平铺，状态一行文字无轮询，
更新按钮无 loading/失败反馈，无日志/重启入口，字段无格式校验。

改造范围：重写 view 为「状态区 + TabbedSection」；新增轮询、
校验、通知、日志/重启（及 ACL）；更新脚本补状态文件（可选，
不做则 KPI 上次结果恒为「—」）。UCI 结构、procd、配置均不动。

## 7. 非目标

- 不做流量统计/查询日志图表（AdGuard 面板已有）。
- 不在页面编辑 adguardhome.yaml / mosdns.yaml / smartdns.conf。
- 不做一键改 dnsmasq 上游（接入方式只提示，不自动改系统 DNS；
  如后续要做，单独设计并带回滚）。
- 不引入 i18n 以外的文案体系；新文案走 `_()` 并补 zh_Hans 翻译。
