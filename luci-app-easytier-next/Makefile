include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-easytier-next
PKG_VERSION:=0.1.0
PKG_RELEASE:=1

LUCI_TITLE:=Lightweight EasyTier dashboard for modern LuCI
LUCI_DEPENDS:=+luci-base +rpcd-mod-ucode +ucode-mod-fs +ucode-mod-uci +ucode-mod-uloop
LUCI_PKGARCH:=all

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
