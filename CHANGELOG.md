# Changelog

本项目的可读变更记录（语义化版本）。

## [0.8.0] - 2026-12-30

- 在「工作区」内平铺本地和远端会话，或按机器折叠。悬停彩色设备图标可查看名称。增加窄屏会话切换。
- 用一次性设备码建立互通组。各成员可以限制哪些设备能控制本机，也能移出成员。
- 增加可选原生视图，复用目标机的 DSH Web 输入栏、模型、消息按钮和插件弹窗。公开版在两端配置 `nativeViews: true` 后启用。
- 修复桌面切换设备可能出现空白窗口，以及连续打开会话时误选上一条的问题。增加升级通知和会话位置恢复。
- 插件和中继版本均为 0.8.0。多端会话需要支持该功能的 HTTPS 中继。升级前阅读[部署说明](docs/deploy-nas.md)和[发行验证](docs/release-0.8.0.md)。

## [0.7.0] - 2026-12-08（插件 0.7.0 · 服务端 0.7.0）

### 修复：一台设备密钥失效拖垮全部客户端（2026-12-08 事故）

- **服务端先验 token 再查限速**：密钥正确的连接无条件放行。此前限速在前，
  而经 openresty 反代后所有外部来源都是 127.0.0.1——一台拿着已删除 token
  的设备无限重试（每分钟 ~90 次 401），5 次失败就把这个共享 IP 锁 60 秒，
  正常客户端全部连坐 429，全线「重连中」
- **失效密钥返回 403**：带了 token 但服务端注册表里没有 → 403 +
  `X-Relay-Error: token-revoked`；未带 token 才回 401。无效密钥重试一万次
  也不会通，客户端应当停止并重新申请，而不是无限退避
- **限速按真实来源 IP**：信任内网/回环反代带来的 X-Real-IP（公网直连无法
  伪造），一台设备出错只锁它自己的出口 IP，不再连坐全家
- **插件识别 403 立即停止重连**：ctl/data 两条链路收到 403 即清空全部重连
  定时器与连接池（此前 ws 库的 error 不带状态码，401 与断网无法区分，只能
  无限退避重试——即「重连中」风暴的客户端侧根源）
- **设置页新增「密钥已失效」状态**：红色横幅明确告知 + 直接展示重新申请
  接入入口，批准后自动恢复，全程无需手动搬 token

### 并入：11-21 线上修复未入库（server.mjs 与仓库漂移 118 行）

- 轮换密钥强制落盘 + 旧密钥宽限期 10 分钟 → 30 天（修复「过一阵就 401」）
- 控制通道/数据连接 30s 心跳 + 入站静默判死（修复假在线 → 503）
- 迟到 drop 保护（修复 1ms 内 connected→lost 的竞态踢线）
- overview API 新增 degraded 字段；503 页面改中文提示

## [0.6.1] - 2026-10-11（服务端 0.6.1）

### 新增

- **客户端显示名**：注册表每项新增可选 `name` 字段（≤64 字符，持久化到
  clients.json）。管理台每个客户端卡片新增「改显示名」入口，配套
  `POST /__relay/admin/api/clients/rename`；清空 = 回退用 ID，且文件里
  不落 name 字段
- **展示优先级**：手机入口页选择列表与事件文案按 显示名 > 客户端上报的
  hostname > 客户端 ID 展示；显示名与 ID 不同时在副标题附注原始 ID
- 管理台 overview API 客户端明细新增 `name` 字段

## [0.6.0] - 2026-10-06（插件 0.6.0 · 服务端 0.5.0）

### 新增（多客户端：不加域名、不加 DNS 也能区分多台电脑）

- **服务端入口页**：手机打开中继地址时，如果服务端挂着多台电脑（或没有任何
  无 domain 默认客户端），返回一个"选择电脑"选择页（`/_/`），列出每台的
  主机名 / 系统 / 在线状态，点哪台进哪台。替代原来多默认候选时静默选第一台、
  纯域名实例返回 421 的行为
- **记住选择**：入口页点选后写 `dsh_relay_route` cookie（30 天），后续流量
  按它路由；切换机器回 `地址+/_/` 重选即可。hello 握手新增 `portal: true`
  能力标记（旧插件忽略，互不兼容风险为零）
- **本机专属二维码**：服务端支持入口页时，插件设置页的公网链接/二维码自动带上
  `?pick=<clientId>`——扫哪台的码就进哪台，不需要任何 DNS / 域名配置
- **切换即回收**：入口页切换客户端时回收同来源 IP 的在途手机连接，浏览器自动
  按新 cookie 重连重路由，不会出现"点了切换还在旧机器上"的陈旧连接问题

### 路由优先级（v0.5.0 语义完全兼容）

Host 域名匹配 → 入口页 cookie → 唯一无 domain 默认客户端；cookie 指向已删除
的客户端时不许静默改道，回入口页重新选择。单客户端部署行为不变（直达，无入口页）。

### 修复

- enroll-e2e 测试 after 漏关 proxy 的监听句柄（此前靠 `--test-force-exit` 强退掩盖，
  裸跑 `node --test` 会永久挂起）

### 新增（服务端 0.6.0 追加 · 2026-10-08）

- **入口页门户密码**：`RELAY_PORTAL_PASSWORD` 非空即启用——打开中继地址（裸路径 `/`
  落到选择页时）与 `/_/`、`?pick=` 专属链接都需先输一次门户密码（种 30 天 cookie），
  不再让知道网址的人直接看到机器列表；密码错误 60s 内 5 次锁 5 分钟；未配置则
  行为不变（向后兼容）

## [0.5.0] - 2026-10-03

### 变更（产品收敛：两条路，做到极简）

- **外接隧道只保留 frp**：删除 cloudflared / natapp / 自定义模板适配器
  （含 raw frpc.toml、http/https 域名形态）。自建中继 + frp + 局域网，三条路不再加第四条
- **frp 表单收敛到两个必填项**：`serverAddr`（支持 `host:port`，缺省端口 7000，
  容忍误粘贴的 `http(s)://` 前缀）与 `token`；远程端口选填，留空 = frps 随机分配。
  旧配置里的 `serverPort` 自动并入地址，多余字段读取时丢弃
- **启动前真实验证**（`tunnel.validate` 端点 + 设置页「验证连接」）：
  1. 配置合法性（纯函数校验 + `frpc verify`，旧版无该子命令则跳过）
  2. 真实登录：`loginFailExit=true` 探针进程真连一次 frps，地址不可达 / token 错 /
     TLS 不兼容当场报错并带日志尾部
  3. 代理就绪确认：从 frpc admin API 确认 proxy running；**远程端口留空时自动发现
     实际分配端口并补出公网 URL / 二维码**（运行期有界轮询，拿到即停、上限 200 次）
- 设置页「启动隧道」= 先验证 → 通过才启动；验证失败绝不启动
- **一键下载 frpc**（`tunnel.installTool` 端点 + 设置页按钮）：机器上没有 frpc 时不再甩
  「请手动安装」，直接托管下载 GitHub Releases 固定版本（v0.61.2）到
  `$DSH_HOME/dsh-relay/bin/`；下载走系统 curl（跟随 HTTP(S)_PROXY 代理，Windows
  自带 curl），失败回退 fetch；解压用系统 tar（Windows zip / posix tar.gz）；全程
  有界超时、内容校验（防错误页伪装）、幂等；托管目录跟随 `DSH_HOME`；
  Node `process.arch` 的 `x64` 正确映射为发行包命名的 `amd64`

### 修复

- **手机卡在 "dsh web authentication required" 鉴权页（自部署中继模式）**：浏览器里留着
  上一个 DSH 进程签发的 dsh-auth cookie（有效期 30 天，而 launch token 每次重启都换），
  代理见到 cookie 就不再注入新 token，DSH 拒绝旧 cookie 后手机端永远自愈不了。
  现在上游 401 时自动剥掉旧 dsh-auth cookie、注入新 token 重试一次（仅 GET/HEAD，
  有界），手机端无感恢复；握手注入上限 3→8 次/分（中继模式下所有客户端共享
  127.0.0.1 来源，原限值过紧）
- **`binPath` 顶层字段失效的存量 bug**：`TunnelManager.start()` 与
  `service.tunnelValidate()` 此前只把 `config` 传给 `resolveBin`，设置里手填的
  frpc 完整路径从未生效（frpc 恰好在 PATH 里时无法暴露）；现合并顶层与 config 两处
- 构建冒烟在 Windows 上因绝对路径未转 `file://` URL 而崩溃（`build-host.mjs`）
- worst-case-tunnel 红线回归移植到 frp 桩（原 custom 命令桩已随适配器删除），
  跨平台经 spawn 拦截层重定向，PASS：spawn 峰值 1/s、RSS 增长 0.9MB、退避有界

### 移除

- `src/tunnels/cloudflared.mjs` / `natapp.mjs` / `custom.mjs` 及对应表单、文案、测试

## [0.4.0] - 2026-09-28

### 新增
- **一键直装**：无需 clone 仓库——`dsh plugin --profile web add 'github:xiaohanqing/dsh-relay#path:packages/plugin'`
  直接从 GitHub 安装（插件包自包含，安装方零构建、零依赖解析）；升级 = 重跑同一条命令
- **外接隧道模式**：免自建服务端，复用已有的 frp 等内网穿透工具
  - 稳定回环注入口（默认 `127.0.0.1:3083`，仅回环监听、被占自动 +1 且实际端口
    持久化；其上流量与 relay 隧道入口同语义——一律按公网强制访问密码 + 限速，
    不信任 Host 头声明）
  - 深度适配 **frp**：表单生成 `frpc.toml`（tcp 端口映射 / http / https 域名复用，
    `transport.tls.enable` 默认开，`loginFailExit = false`），`frpc verify` 启动
    预检（旧版无此子命令时跳过并提示），自动注入回环 admin 端口便于排障；支持
    直接粘贴完整 frpc.toml 的高级模式
  - 深度适配 **cloudflared**：快速隧道免账号拿临时 HTTPS 域名；named tunnel 支持
    填 token 固定域名
  - 深度适配 **natapp**：粘贴 authtoken 即用（国内节点，免费隧道 1Mbps/随机域名）
  - **自定义模板**（万能兜底）：任意工具的启动命令 + 可选配置文件模板，
    支持 `{{port}}` / `{{configFile}}` 占位符，命令按 shell 词法切分防注入——
    bore、rathole、nps 等均可接入
  - **TunnelManager 进程守护**（对齐重连红线）：exit/error once 守卫、manager 级
    退避（60s 硬封顶、稳定运行 60s 才复位）、单进程 spawn 状态机、
    SIGTERM→SIGKILL 进程组收割、日志环形缓冲 50 行；配置类错误不自动重试
- **接入方式三态**：`mode = relay | tunnel | lan`（自建服务端 / 外接隧道 / 仅局域网），
  设置页重构为三选一；0.3.x 配置无 `mode` 字段时按 `relayEnabled` 推导，升级行为
  完全不变
- **pnpm monorepo 重组**：根 `package.json` + `pnpm-workspace.yaml` + `scripts/`
  （check / build / release），CI 全面切换 pnpm；插件包改为**自包含构建**——
  `src/index.js` 经 `build-host.mjs` 打包为 `lib/index.js`（运行时依赖一并内联），
  产物随仓库提交，`dsh plugin add` 本地安装不再依赖包目录内的 node_modules，
  构建脚本对产物与源码不同步直接失败

### 测试
- **worst-case 隧道红线回归**（`test:worst:tunnel`）：隧道目标"起不来→恢复→再亡"
  全程监控 RSS 与 spawn 速率（≤1 次/秒）
- 适配器单测 20+（配置生成 / URL 推导 / 命令切分 / URL 提取 / 二进制定位）、
  TunnelManager 生命周期 10 例、注入口安全契约 e2e（伪造 loopback Host 不免密、
  密码通过后种 cookie、限速锁定）

### 修复
- `logWarn` 双打：`log.warn` 返回 undefined 时误触 console 兜底，同一告警打两遍
- worst-case 速率指标窗口化：排除启动初期连接池建立的预期 burst，指标只度量
  真正的风暴区间

## [0.1.0] - 2026-09-27

首个公开版本。

### 新增
- **packages/plugin**（npm `dsh-relay`）：DSH 插件——本地反向代理（Host/Origin 改写、
  WebSocket 透传、WS 心跳保活）、relay 隧道客户端（连接池 + 指数退避重连 + ping/pong
  探活）、设置页（局域网/NAS 中继二维码、访问密码管理）
- **packages/server**（npm `dsh-relay-server`）：NAS 端单端口 TLS 中继——嗅探分流
  手机流量与插件通道、数据连接池、token 鉴权、失败限速
- 安全：隧道入口（inlet）强制公网 PIN，防 relay token 泄露 + Host 伪造提权；
  8 位访问密码（公网强制/局域网开关）、登录限速、cookie 经 sha256(PIN:sessionKey) 派生
- 测试：协议端到端回环（HTTP/WS/PIN/重连/并发过池）+ 最坏启动路径回归
  （目标不可达→拉起→再杀，RSS/重连速率护栏）
- 文档：协议规格（docs/protocol.md）、NAS 部署指南（docs/deploy-nas.md）

### 修复（0.1.0 内迭代）
- 重连风暴：error/close 双触发无守卫导致指数级重连 → 宿主 OOM（once 守卫 +
  池级退避 + in-flight 封顶）

## [0.2.0] - 2026-09-27

### 新增
- **多租户**：单服务端支持任意多客户端（`clients.json` 注册表），插件按 token 归属、
  各客户端独立控制连接与数据池；手机流量按 Host/域名路由，未匹配落默认客户端，
  无默认则 421；向后兼容单 `RELAY_TOKEN` 部署
- **网页管理台**（`/__relay/admin`）：登录鉴权（独立管理密码，自动生成落盘）、
  会话 cookie、登录限速（5 次锁 5 分钟）；客户端增删即时生效并原子回写
- CLI：`add-client` / `list-clients`
- 空注册表引导启动（准入模式铺垫）

### 修复
- 短响应路径（status/503/421）未兜 socket error，客户端 RST 触发未处理
  ECONNRESET 打崩服务端进程（实测崩溃；回归测试：读响应后 RST 探针）

## [0.3.0] - 2026-09-27

### 新增
- **准入审批**：`POST /__relay/enroll(/poll)`——客户端凭服务端地址申请接入并上报
  身份档案（主机名/OS/MAC/IP/版本），管理台批准后自动生成专属密钥并下发，
  插件零复制粘贴完成接入；严格限速（10 次/分/IP、队列上限 8、10 分钟过期），
  可选邀请码
- **密钥轮换**：手动 + 自动（默认 30 天），通过已认证通道无感推送新密钥；
  旧密钥 10 分钟宽限，宽限期内重连的客户端立即补收新密钥（闭环自愈）
- **管理台 v2**：仪表盘、待审批面板、客户端身份卡片（在线状态/来源 IP/密钥龄期/
  改域名/轮换/删除）、设置区（管理密码/邀请码/轮换周期/池参数）、事件日志
- 插件「一键接入」表单（保留手填密钥串的高级入口）；连接成功上报身份档案
- `settings.json` 管理台可改配置持久化

### 修复
- 插件数据池 in-flight 名额泄漏：open 前失败的连接不归还计数，失败攒够 8 次后
  数据池永久瘫痪（实测踩中；回归测试：死端口撞满后服务端上线必须恢复）
- 数据池重连调度加确定性轮转散布（+0/0.7/1.4/2.1/2.8s），消除退避封顶聚簇
  （重连峰值 5 次/秒 → 稳定 ≤3）
