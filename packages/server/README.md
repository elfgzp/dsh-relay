# DSH Relay Server

多台电脑在工作区互访时，共用一台能直接处理 HTTPS 的中继。以下命令在服务器上运行。手机只需局域网扫码时，可直接[安装插件](../../README.md)。

## Quick start · 创建中继

Use Node.js 22 or later. Run these commands on a trusted server. Put a valid certificate chain and private key for your own hostname in the two paths below. Only the service account should have access to the key and the data directory. Restrict network access during setup.

准备 Node.js 22 或更高版本、OpenSSL 和匹配域名的可信证书。在受信任的服务器上以专用普通用户执行。首次部署先限制网络访问范围。

```sh
git clone --branch v0.8.0 --depth 1 https://github.com/elfgzp/dsh-relay.git
cd dsh-relay/packages/server
npm install --omit=dev --ignore-scripts --no-package-lock
umask 077
mkdir -p certs data
test -e data/clients.json || printf '[]\n' > data/clients.json
test -e data/admin-password || openssl rand -hex 24 > data/admin-password
```

把证书链放到 `certs/fullchain.pem`、私钥放到 `certs/privkey.pem`。确认上面的文件都已准备好，再启动中继。不要把密码、注册表、私钥或服务日志发到群里。

```sh
RELAY_CLIENTS_FILE=data/clients.json \
RELAY_ADMIN_PASSWORD_FILE=data/admin-password \
RELAY_TLS_CERT=certs/fullchain.pem \
RELAY_TLS_KEY=certs/privkey.pem \
node src/server.mjs
```

Use your own hostname in place of `relay.example.com`. Visit `https://relay.example.com:8443/__relay/status` and check for `"ok":true`. The admin console at `/__relay/admin` uses the password stored in `data/admin-password`. Protect the data directory across restarts. Verify the enrollment fingerprint on each machine before approving. [Pair devices](../../README.en.md#pair-two-computers)

以上命令在前台运行，默认监听 8443。将示例域名换成自己的域名，检查状态页后再打开管理台。初始密码在本机的 `data/admin-password` 文件。旧版升级、备份、Docker 运行方法见[部署指南](../../docs/deploy-nas.md)。[连接两台电脑](../../README.md#连接两台电脑)
