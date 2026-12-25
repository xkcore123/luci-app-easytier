# EasyTier Next

面向现代 OpenWrt / ImmortalWrt LuCI 的轻量管理页。安装后从 **VPN → EasyTier Next** 进入。可与旧版面板并行安装，复用设备已有的 EasyTier 服务、UCI 和 TOML。

- **运行概览**直接读取 Linux 进程和 TUN 计数，每 4 秒采样一次。核心版本和虚拟地址单独查询，缓存 60 秒。
- **网络节点**显示路由、共享网段、隧道协议、IPv4/IPv6、连接方向和延迟。进入页面时按需查询，页面可见期间每 20 秒更新，也可手动刷新。
- **TOML 配置**支持文件模式下编辑 `/etc/easytier/config.toml`。保存先运行当前核心的 `--check-config`，检查文件是否已被其他操作修改，通过后原子替换。重启 EasyTier 服务后加载新配置。

面板复用 `rpcd`，无需额外常驻进程。浏览器后台标签页暂停刷新，配置页按需读取。读写 TOML 需要 EasyTier Next 的写权限。

## 构建和安装

在 GitHub Actions 中选择 **Build EasyTier Next → Run workflow**，单独构建面板。下载构建产物后解压，用随附的 `SHA256SUMS` 校验 APK。完整的 **Build-OpenWrt-EasyTier** 工作流也会在 SNAPSHOT 构建中生成此包。

将 APK 上传到已运行 EasyTier 的设备，安装后刷新 LuCI。

```sh
apk add --allow-untrusted /tmp/luci-app-easytier-next-0.1.0-r1.apk
```

节点查询使用 `easytier-cli` 的默认本机 RPC 地址 `127.0.0.1:15888`。节点详情要求核心在该地址提供 RPC。TOML 文件上限为 32 KiB，保存还受 LuCI RPC 请求体上限约束。
