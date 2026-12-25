# EasyTier Next

面向现代 OpenWrt / ImmortalWrt LuCI 的轻量管理页。安装后从 **VPN → EasyTier Next** 进入。可与旧版面板并行安装，复用设备已有的 EasyTier 服务、UCI 和 TOML。

- **运行概览**每 4 秒采样进程和 TUN 流量，每 30 秒从内核读取接口状态、MTU 和地址。TUN IPv6 标注链路本地地址。展开“网络详情”可查看节点 ID、完整版本、子网掩码、共享网段、STUN 公网地址、NAT 类型、监听端口和累计流量。核心信息缓存 60 秒。“接口与防火墙”只读展示原版启动脚本的 UCI 设置，实际规则可在 LuCI 防火墙页核对。
- **网络节点**列出远端节点、虚拟地址、直连或中转路径、协议和延迟。多条直连展示最低延迟，中转展示路径延迟。展开可看节点 ID、版本、共享网段、NAT 以及每条隧道的协议、地址族、方向、延迟、丢包率和累计流量。页面可见期间每 20 秒更新，也可手动刷新。
- **TOML 配置**支持文件模式下编辑 `/etc/easytier/config.toml`。保存先运行当前核心的 `--check-config`，检查文件是否已被其他操作修改，通过后原子替换。重启 EasyTier 服务后加载新配置。

- **核心升级**展示安装路径、程序大小和可用空间。点“检查更新”才访问 GitHub 稳定版接口。发现新版本后，确认安装会同步更新 `easytier-core` 和 `easytier-cli`，运行中的 EasyTier 服务将短暂重启。面板和 `easytier-web` 单独管理。版本以程序实际输出为准，直接更新二进制文件后 APK 包管理器仍显示原包版本。

面板复用 `rpcd`，无需额外常驻进程。后台标签页暂停刷新，配置和升级页按需读取。读写 TOML 和核心升级需要 EasyTier Next 的写权限。

## 核心升级

升级任务在独立进程中运行。下载前检查内存和临时空间。官方 ZIP 直连失败时通过 ghproxy.net 重试，大小和 SHA-256 始终取自 GitHub 官方接口。校验后只提取当前架构的 Core 和 CLI，核对空间与程序版本，文件模式下再用新核心校验现有 TOML。更新要求两个程序为同一受保护目录下的常规文件，文件系统支持硬链接和原子重命名。

替换时临时保留旧文件的硬链接。若重启或本机 RPC 检查失败，尝试恢复原程序并重启。正常完成或成功恢复后清理临时文件。仅在自动恢复失败时保留现场以便修复。原版启动脚本负责接口、防火墙区域、转发和入站规则。

## 构建和安装

在 GitHub Actions 中选择 **Build EasyTier Next → Run workflow**，单独构建面板。下载构建产物后解压，用随附的 `SHA256SUMS` 校验 APK。完整的 **Build-OpenWrt-EasyTier** 工作流也会在 SNAPSHOT 构建中生成此包。

将 APK 上传到已运行 EasyTier 的设备，安装后刷新 LuCI。

```sh
apk add --allow-untrusted /tmp/luci-app-easytier-next-0.1.0-r2.apk
```

节点查询使用 `easytier-cli` 的默认本机 RPC 地址 `127.0.0.1:15888`。节点详情要求核心在该地址提供 RPC。TOML 文件上限为 32 KiB，保存还受 LuCI RPC 请求体上限约束。
