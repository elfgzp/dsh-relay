# DSH Relay 接入测试记录

测试版本为插件 `0.7.2-dev.ca`。本次验证使用临时 profile、本地 TLS 服务端和一次性证书。浏览器单独加载插件构建产物，使用合成的 RPC 数据。复现时不需要真实设备、业务账号或线上服务器。

## 结果

| 检查 | 结果 |
| --- | --- |
| 构建与语法 | host 和 client 重新构建后与源文件同步，43 个文件通过语法检查 |
| 插件 | 116 项通过，0 失败，含 7 项专用 CA、仅回环监听和自动接入专项测试 |
| 服务端 | 48 项通过，0 失败，含接入审批、申请指纹与连接恢复 |
| 自动接入 | 全新配置经插件 RPC 申请，真实 HTTPS 轮询，管理员核对指纹并批准后 WSS 上线。批准后保留 CA、关闭局域网和开启局域网认证的设置 |
| 网络信息 | 联动申请中 MAC 和 IP 列表为空。清空服务端待审批档案快照后，WSS 重连再次上报的列表仍为空 |
| 机主权限 | 路由直接传入和 `connection.admit` 返回的机主身份均通过。非机主、不完整的身份和已失效的 Peer 均被拒绝。无 Peer 的旧版环境无法调用联动接口 |
| 已有授权 | 自动接入拒绝重复申请、离线重申和审批期间新增的本地授权覆盖。手动重配与取消可用 |
| 信任范围 | 拒绝跨端口、跨路径、明文降级、跳转和无效证书文件。未配置 CA 的测试客户端拒绝临时证书 |
| 局域网 | 关闭时绑定回环，开关来回切换后两个独立注入口保持回环，原有 Relay 注入口端口不变 |
| Desktop CLI | macOS 上使用 `0.4.0-rc.1` 在临时 profile 离线安装同一包两次，只新增一个插件入口。已有 bundles 和配置补丁保留，入口导入、双端产物与许可逐字节比对通过 |
| Chrome | 点击申请，确认预设地址只读、显示完整指纹、隐藏重复提交入口，取消后可重新申请。未出现页面脚本错误 |
| 重连 | 模拟目标离线、恢复、再离线。重连尝试峰值为每秒 2 次（3 秒滑动平均），RSS 增长 4.3 MB |

上述 CLI 验证覆盖安装和模块装载，没有启动真实桌面会话。自动接入的 HTTPS 和 WSS 来自本地集成测试。截图只证明插件设置页的展示与交互。

包 `dsh-relay-0.7.2-dev.ca.tgz` 的 SHA-256 为 `151159e9ae7e061a34d5b6df513f82ff01b57aaa1dd2d3a49b13fa6989c59cd9`。核验范围包括 `lib/index.js`、`client/client.js`、`cordis.patch.yml` 和 MIT 许可。

## 复现

本次使用 Node.js 26.14.0、pnpm 11.25.0 和 OpenSSL 4.1.1。进入仓库根目录，确保本机命令行有 `openssl`。以下命令适用于 POSIX shell。

```sh
pnpm install --frozen-lockfile --ignore-scripts
export DSH_HOME="$(mktemp -d)"
pnpm --filter dsh-relay build
pnpm build
pnpm check
pnpm test
pnpm test:worst
```

只跑本次接入专项可用以下命令。

```sh
node --test --test-timeout=30000 --test-force-exit packages/plugin/test/scoped-enrollment.test.mjs
```

在已安装 DSH Desktop 的 macOS 上，将 `DSH_CLI` 设为桌面版自带的 CLI 绝对路径。脚本会新建临时 profile，打包后通过真实 CLI 离线安装两次并清理临时目录。

```sh
DSH_CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" node scripts/check-desktop.mjs
```

可选的浏览器测试需要已安装的 Chrome、React 18 和 Playwright。测试页面阻止外部请求。加上 `--screenshot` 可更新下图。

```sh
fixture="$(mktemp -d)"
npm --prefix "$fixture" install --ignore-scripts react@18.3.1 react-dom@18.3.1 playwright@1.62.1
NODE_PATH="$fixture/node_modules" node scripts/check-settings.cjs --screenshot
```

## 设置页示例

下图使用 0.8.1 客户端和合成申请数据，已重新检查申请、指纹显示和取消操作。[查看 0.8.1 安装与多端验证](release-0.8.1.md)

![插件设置页显示等待审批、申请指纹和取消入口，局域网入口关闭](assets/enrollment.png)

详细配置见[接入说明](deploy-nas.md#4-电脑端配置)和[RPC 说明](protocol.md#插件接入状态)。
