# 部署 HTTPS 中继

在一台所有参与设备都能访问的主机上部署一次。局域网内也能自建，只有从外网连接家庭网络时才需要额外的公网路由。只想用手机同网扫码时，直接按[插件快速开始](../README.md)操作。

## 1. 准备主机

先按[服务端快速开始](../packages/server/README.md)获取对应版本、准备证书和数据目录。直接用 Node 运行时，照该页启动即可。使用 Docker 时，在 `packages/server` 目录完成相同的文件准备，跳过 npm 安装和 Node 启动步骤。

- 证书应覆盖所有设备使用的中继域名。更新证书后重启服务。不要把私钥复制给客户端。
- 默认端口是 8443。向外映射 443 时使用 TCP 转发。多端会话要求中继自身收到 TLS 连接，仅在上游终止 HTTPS 后转发明文 HTTP 无法提供设备组会话。
- 限制管理入口的网络访问。对外提供选择页时，建议设置 `RELAY_PORTAL_PASSWORD`。只批准已核对完整申请指纹的请求。

## 2. 使用 Docker Compose

Compose 将本机的 `./data` 和 `./certs` 挂载到容器。以拥有这些文件的普通 Linux 用户启动。用下面的环境变量让容器采用该用户的 UID 和 GID，避免给其他用户开放私钥。日后管理同一服务时沿用相同设置。

```sh
export RELAY_RUN_AS="$(id -u):$(id -g)"
docker compose up -d --build
docker compose ps
```

将域名换成自己的地址，在浏览器访问 `https://relay.example.com:8443/__relay/status` 检查服务。管理台位于同一域名的 `/__relay/admin`，使用 `data/admin-password` 中的密码。默认 Compose 使用可写的 `data/clients.json` 注册表。配置单台机器的固定密钥不能代替注册表。

## 3. 从旧版升级

停止旧中继，安全备份完整数据目录、服务配置和证书。已有注册表请直接保留，切勿用空数组覆盖。对缺少登记标识的老注册表，先在停服时用新版运行一次以下命令，再启动新版服务。Docker 用户可以使用已重新构建的镜像，执行 `docker compose run --rm relay node src/server.mjs init-registrations /data/clients.json`。

```sh
node src/server.mjs init-registrations data/clients.json
```

升级各端插件并重启对应实例。回滚时停服并恢复匹配版本的程序和备份。不要把测试注册表写入正式目录。

## 4. 电脑端配置

打开「设置 → DSH Relay → 自建服务端」。任选一种接入方式。

- **一键接入**　填写服务端地址并点「申请接入」。与管理员核对完整的 64 位申请指纹。管理员批准后插件会自动保存授权并连接。
- **手动接入**　使用管理台「添加客户端」生成的密钥串，填写地址和密钥串后点「连接中继」。

状态显示「已连接服务端」后，即可在手机上扫码打开。

### 可选的专用 CA 与仅回环监听

使用受系统信任的证书时无需额外配置。自建 CA 的用户可以在本机 `$DSH_HOME/dsh-relay/settings.json` 合并以下字段，缺省 DSH_HOME 为 `~/.dsh`。此示例适用于尚未接入的新设备，请保留现有配置和授权。用真实服务地址及本机 PEM 证书文件的绝对路径替换示例，证书文件只放公开证书，勿放私钥。

```json
{
  "relayUrl": "https://relay.example.org:8443",
  "relayCaFile": "/absolute/path/to/relay-ca.pem",
  "relayEnabled": false,
  "mode": "relay",
  "lanEnabled": false,
  "lanAuthEnabled": true
}
```

首次启动后，在 DSH 设置的 **DSH Relay** 页面申请接入。专用 CA 仅用于预设 HTTPS 服务与对应 WSS 通道。申请和轮询保留证书与主机名验证，不跟随重定向。预设地址在界面上只读，路径仅由主机读取。调整地址或 CA 时请同时更新本机配置并重启插件。旧版本服务端没有指纹展示时，管理员可从授权管理接口返回的申请 ID 在本地计算 SHA-256，详见[协议说明](protocol.md#插件接入状态)。

`lanEnabled: false` 让插件主代理仅监听 `127.0.0.1`。主端口默认为 3082，被占用时向上尝试最多 9 个端口。启用局域网直连会将主代理改绑至 `0.0.0.0`，关闭后恢复回环监听。独立的 Relay 注入口使用回环动态端口。此开关不改变 DSH 自身 Web 服务的监听地址。

参见[接入测试和设置页截图](relay-enrollment-check.md)。

## 5. 多客户端（可选）：一个服务端带多台电脑

在管理台清理旧登记前，请先[核对客户端 ID 和删除确认画面](device-switch-validation.md)。

一个中继地址可以登记多台 DSH。若要在工作区中互访，还需[用设备码配对](../README.md#连接两台电脑)。

### 推荐方式：入口页 + 专属二维码（零 DNS）

1. 新电脑装好 DSH + 插件，设置页「一键接入」申请，或管理台「添加客户端」
2. 服务端 ≥ 0.5.0 后，手机打开中继地址时若有多台电脑，会先看到**「选择电脑」入口页**
   （`地址/_/`），列出每台的主机名 / 在线状态；点哪台进哪台，选择记住 30 天
3. 每台电脑设置页的**二维码只指向自己**（链接带 `?pick=<clientId>`）——扫哪台的码进哪台
4. 换机器：重新扫对应二维码，或手机打开 `中继地址/_/` 重选

服务端会即时回收切换前同来源的旧连接，浏览器自动按新选择重连，不会停留在旧机器上。

**可选：入口页门户密码**（公网部署推荐开启）——compose 里加
`RELAY_PORTAL_PASSWORD: ${RELAY_PORTAL_PASSWORD:-}` 并在 `.env` 设一个密码，
`/_/` 与 `?pick=` 链接就要先输它（30 天 cookie 记住）；密码错误 60s 内 5 次锁 5 分钟。
不配置则入口页不设门（进各台电脑仍要各自的访问密码）。

### 可选：域名路由（进阶）

仍支持给每个客户端绑一个 domain（管理台设置），各域名都解析到家里 IP，手机访问
哪个域名就进哪台电脑，且**域名匹配优先于入口页 cookie**。注意通配符证书只覆盖
一级子域，新域名要取同级（如 `dshrelay2.example.com`）。保留一条**不带 domain**
的客户端作为默认（裸地址直达）；全部都带 domain 且 Host 不匹配时回入口页。

管理台（`地址/__relay/admin`）可以看每个客户端的在线状态、添加 / 删除客户端；
CLI 等价方式：

```bash
cd packages/server
# 加一个客户端（token 会打印出来，填到对应电脑的插件设置页）：
docker compose run --rm relay node src/server.mjs add-client /data/clients.json home dsh.example.com
```

规则：

- 各客户端分别持有连接密钥。已配对的组员默认双向互通，权限可以在各台电脑的设备管理里单独调整。
- 查看现状：`docker compose run --rm relay node src/server.mjs list-clients /data/clients.json`

## 排障

| 症状 | 检查 |
|---|---|
| 插件一直「重连中」 | `curl https://域名/__relay/status` 通不通；token 是否一致；路由器 443→8443 是否 TCP 转发 |
| 浏览器打开域名 503 | 服务端起来了但插件未连接（池为空）——检查插件设置页状态 |
| 打开是登录页但密码总是错 | 请核对公网与局域网入口各自的 PIN，重启后浏览器可能需要重新登录 |
| 手机流量走不了、设置页正常 | 检查 NAS 时间是否准确（TLS 对时间敏感）；ALPN 是否被中间设备改写（本服务端强制 http/1.1） |
| 家里 IP 变了 | 上 DDNS；域名解析生效后无需改插件（插件始终主动外连） |

## 安全清单

- [ ] 注册表、密码、证书私钥和应用日志只对管理员及服务账号可读
- [ ] 路由器**只**转发了 443（和签证书用的 80），不要把 NAS 管理界面暴露公网
- [ ] 访问密码、设备码和入口二维码只提供给可信设备
- [ ] 升级时先备份，再从相应版本的源码重新构建镜像
