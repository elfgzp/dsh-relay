# DSH Relay · 多端会话

在同一个 DeepSeek Harness 窗口里打开笔记本和开发机的会话，按机器分组或按时间混排。开启原生视图后，每个窗格使用目标机的模型、工具栏和 Web 插件。

![两台机器并排续聊，右侧显示目标机独有的收藏弹窗](https://raw.githubusercontent.com/elfgzp/dsh-relay/main/docs/assets/workspace-sessions/native-dialog.png)

*隔离演示使用虚构设备、回声模型和测试扩展。右侧的收藏功能由目标机插件提供。*

## 快速开始

**桌面版**　在「插件 → 添加插件」粘贴下方完整安装包地址，安装并启用。使用插件市场时请核对来源 **elfgzp/dsh-relay#plugin**。同名插件不能在一个配置中共存。

```text
https://github.com/elfgzp/dsh-relay/releases/download/v0.8.1/dsh-relay-0.8.1.tgz
```

**Web 版**　在实际运行的配置中安装，再重启该 DSH 实例。以下命令适用于名为 `web` 的配置。

```sh
dsh plugin --profile web add https://github.com/elfgzp/dsh-relay/releases/download/v0.8.1/dsh-relay-0.8.1.tgz
```

### 手机访问一台电脑

手机和电脑连接同一个可信 Wi-Fi。在电脑上打开「设置 → DSH Relay → 局域网直连」，用手机扫码，在相应的「访问密码」旁点「显示」查看 PIN。默认开启局域网入口和密码，局域网 HTTP 不加密，不需要时可关闭入口。公网入口有单独的 PIN。

### 在一个工作区连接多台电脑

1. 每台电脑都安装插件，选择「自建服务端」，向[同一台 HTTPS 中继](https://github.com/elfgzp/dsh-relay/blob/main/docs/deploy-nas.md)申请接入。管理员核对完整申请指纹后批准。
2. 在已接入的电脑上点「工作区」右侧电脑图标，打开「设备管理 → 生成设备码」。另一台电脑在「连接其他设备」中输入这 8 位数字，点「连接」。设备码一次有效，5 分钟后失效。
3. 点「按机器」，展开目标机后选一条会话续聊，或点机器名旁的「＋」新建。用「平铺」按最近更新时间混排，悬停图标可读机器名。再次点电脑图标可返回本地列表。

**只邀请可信设备。** 新成员默认与全组双向互通，消息可能触发目标机工具。在「设备管理 → 哪些设备可以控制本机」取消勾选可单向阻止访问。「移出组」会断开该设备与全组的互访。

### 使用目标机的原生输入框和插件

公开版默认使用普通会话模式。若接受完整 DSH Web 访问权限，请在两端实际使用的 `$DSH_HOME/profiles/<profile>/cordis.patch.yml` 中合并以下配置，然后重启两端。默认目录为 `~/.dsh`。若已有同名条目，合并到其 `config` 中，保留其他设置。若文件只有空列表 `[]`，用下面的列表替换它。

```yaml
- id: dsh-relay
  config:
    nativeViews: true
```

原生视图可访问目标机的模型、插件、文件工具和设置。需要两端宿主和中继支持。目标机启用新的 Web 插件后，按该插件要求重启目标端，再重新打开会话。桌面独占功能和独立登录仍取决于目标机环境。

[图文指南](https://github.com/elfgzp/dsh-relay#readme) · [配对和撤销](https://github.com/elfgzp/dsh-relay/blob/main/docs/workspace-sessions.md) · [原生视图验证](https://github.com/elfgzp/dsh-relay/blob/main/docs/native-conversations.md) · [English](https://github.com/elfgzp/dsh-relay/blob/main/README.en.md)

## 安装与升级说明

- 本包内含宿主和浏览器构建产物，无需在使用者机器上构建。使用 Node.js 22 或更高版本。运行时由 DSH 提供 Cordis。
- 升级前备份中继数据、当前配置和草稿。用本仓库新版本的完整安装地址更新。下载图标可通知支持该功能的设备，不能替代本机的升级来源配置。旧宿主或不支持的安装来源需手动更新和重启。
- 重新打开列表会尝试恢复最近两条会话的位置。网页刷新不保留未发送草稿，也不会重发消息。
- 在仓库根目录运行 `pnpm install --frozen-lockfile`、`pnpm build` 和 `pnpm test` 可验证构建及测试。遵循 [MIT 许可](https://github.com/elfgzp/dsh-relay/blob/main/LICENSE)。
