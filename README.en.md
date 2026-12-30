# <img src="assets/relay.png" alt="" width="34"> DSH Relay

Open conversations from several DeepSeek Harness computers in one workspace. Keep a draft on your laptop while you run a task on a development machine. The optional native view uses the remote computer’s own composer, model picker and Web plugins.

[简体中文](README.md) · [Download 0.8.1](https://github.com/elfgzp/dsh-relay/releases/download/v0.8.1/dsh-relay-0.8.1.tgz) · [Relay setup](packages/server/README.md)

![Two native conversations, with a test extension open on the right](docs/assets/workspace-sessions/native-dialog.png)

*Isolated demo with fictional device names and local echo models. Only the computer on the right has the test extension installed.*

## Quick start

**Desktop** — Open **Plugins → Add plugin**. Paste the URL below, install and enable the plugin. Save your drafts before restarting DSH. In the market, check for **elfgzp/dsh-relay#plugin**. The bare npm package name belongs to a different author.

```text
https://github.com/elfgzp/dsh-relay/releases/download/v0.8.1/dsh-relay-0.8.1.tgz
```

**Web** — Run this command for the profile you actually use, then restart that instance. Desktop uses a separate profile.

```sh
dsh plugin --profile web add https://github.com/elfgzp/dsh-relay/releases/download/v0.8.1/dsh-relay-0.8.1.tgz
```

**One computer and a phone** — On trusted Wi-Fi, open **Settings → DSH Relay → LAN direct** on the computer. Scan the QR code and reveal the PIN next to that entry. Public access uses a separate PIN. The LAN listener and its PIN are enabled by default. LAN HTTP is unencrypted. Turn the listener off when unused. For access over the internet, use a trusted HTTPS relay. Starting in 0.8.1 the plugin only supports the built-in relay and direct LAN access. Users of older external clients must explicitly connect a relay. Existing LAN and PIN preferences stay in place.

## Pair two computers

1. Install the plugin on both computers. Request enrollment on the same [self-hosted HTTPS relay](packages/server/README.md). Compare each full request fingerprint before approving in the relay admin console.
2. From the computer icon beside **Workspace**, open device management on the first computer. Generate a single-use code and enter it on the second computer within five minutes. Web PINs and device codes are separate.
3. Expand a computer and select a conversation or click **+** to start one. Switch to the flat list for recent activity across computers. Hover over a colored icon to see the computer name.

| Recent conversations | Grouped by computer |
| --- | --- |
| ![Flat view with device tooltip](docs/assets/workspace-sessions/icons-hover.png) | ![Grouped view](docs/assets/workspace-sessions/icons-groups.png) |

**Trust boundary.** By default, every member can view, start, resume and stop other members’ regular workspace conversations. Prompts can invoke tools. In device management, uncheck a member to block its access to this computer, or remove it from the whole group. Only pair trusted computers. The relay can see forwarded content.

### Optional native views

Full native access includes the target computer’s DSH Web settings, models, plugins and file tools. To opt in, merge this entry into the active profile’s `~/.dsh/profiles/<profile>/cordis.patch.yml` on both computers. Adapt the base directory if you set `DSH_HOME`. Replace an empty `[]` or merge into an existing entry, preserving your other settings. Restart both instances.

```yaml
- id: dsh-relay
  config:
    nativeViews: true
```

The relay and both DSH hosts must support native views. After enabling a new Web extension on the target, follow its restart instructions and reopen the conversation. Desktop-only features and separate service logins depend on the target environment. Save unsent drafts before refreshing.

[Release checks](docs/release-0.8.1.md) · [Mobile screenshots](docs/mobile-sessions.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

This fork of [xiaohanqing/dsh-relay](https://github.com/xiaohanqing/dsh-relay) adds device groups, a shared workspace list and side-by-side native conversations.
