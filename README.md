# <img src="assets/relay.png" alt="" width="34"> DSH Relay

**多端会话**让你在一个 DeepSeek Harness 窗口里继续另一台电脑上的对话。在笔记本上打开开发机的会话，旁边保留办公室电脑的草稿。切换设备时，模型、工作目录和工具都跟着会话走。

[快速开始](#快速开始) · [多机配对](#连接两台电脑) · [安装包](https://github.com/elfgzp/dsh-relay/releases/download/v0.8.1/dsh-relay-0.8.1.tgz) · [English](README.en.md)

![工作区里同时打开办公室电脑和云端开发机，右侧展示开发机的插件弹窗](docs/assets/workspace-sessions/native-dialog.png)

*隔离演示。左侧保留未发送的草稿，右侧打开了仅安装在开发机上的「会话收藏」测试扩展。原生视图需要在两端开启。*

## 快速开始

### 1. 安装插件

**DSH Desktop**　在「插件 → 添加插件」中粘贴下方完整地址，安装并启用。遇到重启提示时先保存草稿，再重启当前实例。

```text
https://github.com/elfgzp/dsh-relay/releases/download/v0.8.1/dsh-relay-0.8.1.tgz
```

**DSH Web**　在运行 DSH 的机器上执行以下命令，然后重启对应实例。自定义配置请将 `web` 换成实际使用的配置名。

```sh
dsh plugin --profile web add https://github.com/elfgzp/dsh-relay/releases/download/v0.8.1/dsh-relay-0.8.1.tgz
```

安装完成后，在「设置」中可以看到 **DSH Relay**。插件市场里请核对来源 **elfgzp/dsh-relay#plugin**。npm 上的同名包来自其他作者，请使用上方完整链接。桌面版与 Web 版使用各自的配置。

### 2. 选择用法

| 想做什么 | 从哪里开始 | 需要自己部署什么 |
| --- | --- | --- |
| 手机在同一 Wi-Fi 下接着聊 | 电脑端「设置 → DSH Relay → 局域网直连」扫码 | 无 |
| 在一台电脑上接着聊另一台电脑的会话 | [连接两台电脑](#连接两台电脑) | 一台共享的 HTTPS 中继 |
| 手机从外网访问 | 连接中继后扫公网二维码 | 一台可信的 HTTPS 中继 |

**手机第一次打开要输什么？** 在目标电脑上找到刚才扫码的区域，点「访问密码 → 显示」。局域网和公网各有自己的 8 位 PIN，电脑重启后浏览器可能需要重新输入。局域网入口和密码默认开启，HTTP 只适合可信网络。不需要时关闭局域网入口。

**从旧版本升级**　0.8.1 只提供局域网直连和自建 HTTPS 中继。原来使用外接穿透的用户需手动连接中继。升级不会自动切换到其他公网入口，原有局域网开关和 PIN 设置保持不变。

## 连接两台电脑

以笔记本和开发机为例。两台都装好插件，并保持 DSH 运行。没有中继时，先按[部署指南](docs/deploy-nas.md)启动服务端。

1. **登记两台机器。** 各自打开「设置 → DSH Relay → 自建服务端」，填写同一个中继地址，例如 `https://relay.example.com:8443`，点「申请接入」。管理员在 `/__relay/admin` 核对每台机器的完整申请指纹后批准。两端应显示「已连接服务端」。
2. **在开发机生成设备码。** 点「工作区」标题右侧的电脑图标，选择「设备管理 → 生成设备码」。这组 8 位数字只能使用一次，5 分钟后过期。
3. **在笔记本上连接。** 打开「设备管理 → 连接其他设备」，输入设备码并点「连接」。看到「连接成功」后，选择「按机器」，展开开发机，点已有会话续聊，或用「＋」新建。之后再加机器，在组内任意一台生成新码即可。

> **只邀请可信设备。** 新成员默认与全组双向互通，可以查看、续聊和停止已登记工作区的普通会话。消息可能触发目标机工具。要单向限制访问，在被控机的「设备管理 → 哪些设备可以控制本机」取消勾选。选择「移出组」可断开该设备与全组的互访。中继会处理转发内容，请使用自己信任的服务端。

### 使用远端的原生输入框和插件

公开版默认使用普通会话模式。**原生视图会开放目标机完整的 DSH Web 权限**，包括模型、文件工具、插件和设置。两端同意后，分别在正在使用的 `~/.dsh/profiles/<profile>/cordis.patch.yml` 中合并以下条目，再重启两端 DSH。自定义了 `DSH_HOME` 时以该目录为准。

```yaml
- id: dsh-relay
  config:
    nativeViews: true
```

若文件只有空列表 `[]`，用上面的列表替换。若已有 `dsh-relay` 条目，在其 `config` 下加入该字段，保留其他配置。两端宿主、插件和中继都需支持原生视图。目标机装了新插件后，按插件要求重启目标端，重新打开会话即可查看。桌面专属功能和另需登录的服务取决于目标机环境。[查看后装插件验证](docs/native-conversations.md)

## 工作区和手机界面

| 平铺 | 按机器 |
| --- | --- |
| ![悬停彩色图标显示办公室电脑](docs/assets/workspace-sessions/icons-hover.png) | ![按机器折叠会话，可从设备行新建](docs/assets/workspace-sessions/icons-groups.png) |
| 按最近更新时间混排。悬停彩色图标查看设备名。 | 展开一台机器查看会话，点「＋」在该机新建。 |

<p align="center">
  <img src="docs/assets/workspace-sessions/mobile-group.png" width="32%" alt="手机侧栏按机器展开">
  <img src="docs/assets/workspace-sessions/mobile-switch.png" width="32%" alt="手机从顶部切换会话">
</p>

手机上展开侧栏选设备，用顶部会话菜单切换。以上截图使用测试数据和手机尺寸的浏览器视口。重新打开列表会尝试恢复最近两条会话的位置，刷新前请先保存草稿。

## 使用帮助

- [设备码、PIN 和权限常见问题](README.zh-CN.md) · [配对、撤销与恢复](docs/workspace-sessions.md) · [手机操作](docs/mobile-sessions.md)
- [自建中继与旧版升级](docs/deploy-nas.md) · [部署验收](docs/acceptance-checklist.md) · [安全说明](SECURITY.md)
- [0.8.1 安装与四端测试](docs/release-0.8.1.md) · [设备图标](docs/session-icons.md) · [四端互测](docs/four-device-sessions.md) · [原生会话](docs/native-conversations.md)
- [插件包](packages/plugin/README.md) · [中继代码](packages/server/README.md) · [更新记录](CHANGELOG.md)

本项目基于 [xiaohanqing/dsh-relay](https://github.com/xiaohanqing/dsh-relay) 开发，沿用 [MIT 许可](LICENSE)。此分支在手机访问的基础上增加设备组、工作区多端列表和并排原生会话。
