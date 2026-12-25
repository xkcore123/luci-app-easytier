# EasyTier Next

面向现代 OpenWrt / ImmortalWrt 的独立 LuCI 面板，从 **VPN → EasyTier Next** 进入。设备需安装 EasyTier Core 和 CLI。Next 自带 procd 服务、UCI 配置、网络管理和升级器，可以独立于原版 LuCI 运行。

## 配置和迁移

- 新装时在 **TOML 配置** 保存组网配置，再从 **运行概览 → Next 服务、接口与防火墙** 启用服务、保存并启动。Next 通过本机 RPC `127.0.0.1:15888` 管理核心，TUN 名称由 TOML 的 `dev_name` 指定。
- 从原版迁移时，首次安装或从 r3 升级会导入本地 TOML 模式的配置和启动选项。原有的 `/etc/easytier/credentials.json` 随同迁移。已有 Next 配置优先。原版命令行模式、Web 控制台和其他外部文件需单独处理。
- 两个面板并存时，原服务运行期间可在 Next 查看状态并编辑 Next 的配置。核对后点 **切换到 Next**，确认短暂断线，等待显示 **运行中 · Next** 并核实节点连接。此时可以卸载原版 LuCI 和它的语言包，保留核心包。
- Next 使用 `/etc/config/easytier_next`、`/etc/easytier-next/config.toml` 和 `/etc/init.d/easytier-next`。TOML 保存前调用核心 `--check-config`，检测并发修改后原子替换。重启 Next 加载新配置。
- 启动时按设置同步 EasyTier 接口、区域、转发和通配监听端口对应的 WAN 入站规则。沿用现有具名区域，配置有变化才提交和重载。关闭自动配置会保留现有设置。有待提交的网络或防火墙修改时跳过同步，可查看系统日志。

## 运行面板

- **运行概览**每 4 秒读取进程和 TUN 流量，每 30 秒更新接口、MTU 和地址。节点名和 ID 并列，核心版本含构建号。网络详情显示掩码、共享网段、STUN 地址、NAT、监听端口和累计流量。展开 ACL 可查看核心返回的策略和规则数，结果缓存 60 秒。
- **网络节点**每 20 秒更新。展开显示隧道方向、协议、地址族、延迟、丢包率和流量。主动拨出的连接器显示协议、主机和端口。后台标签页暂停刷新。
- **核心升级**按需检查稳定版或最近 20 个发布中的带版本号预发布版，跳过滚动 nightly。仅提供更高版本，安装前重新核对渠道和摘要，同时升级 Core 和 CLI。APK 包管理器记录的版本可能与二进制实际版本不同。

## 核心升级

升级任务在独立进程中运行。下载前检查内存和临时空间。官方 ZIP 直连失败时通过 ghproxy.net 重试，大小和 SHA-256 始终取自 GitHub 官方接口。校验后只提取当前架构的 Core 和 CLI，核对空间与程序版本，文件模式下再用新核心校验现有 TOML。更新要求两个程序为同一受保护目录下的常规文件，文件系统支持硬链接和原子重命名。

替换时临时保留旧文件的硬链接。若重启或本机 RPC 检查失败，尝试恢复原程序并重启。正常完成或成功恢复后清理临时文件。仅在自动恢复失败时保留现场以便修复。

## 构建和安装

在 GitHub Actions 中选择 **Build EasyTier Next → Run workflow**，单独构建面板。下载构建产物后解压，用随附的 `SHA256SUMS` 校验 APK。完整的 **Build-OpenWrt-EasyTier** 工作流也会在 SNAPSHOT 构建中生成此包。

将 APK 上传到已运行 EasyTier 的设备，安装后刷新 LuCI。

```sh
apk add --allow-untrusted /tmp/luci-app-easytier-next-0.1.0-r4.apk
```

节点查询使用 `easytier-cli` 的默认本机 RPC 地址 `127.0.0.1:15888`。节点详情要求核心在该地址提供 RPC。TOML 文件上限为 32 KiB，保存还受 LuCI RPC 请求体上限约束。
