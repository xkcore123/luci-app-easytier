include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-easytier-next
PKG_VERSION:=0.1.0
PKG_RELEASE:=2

LUCI_TITLE:=Lightweight EasyTier dashboard for modern LuCI
LUCI_DEPENDS:=+luci-base +rpcd-mod-ucode +rpcd-mod-file +ucode-mod-fs +ucode-mod-uci +ucode-mod-ubus +ucode-mod-rtnl +ucode-mod-uloop +curl +ca-bundle +unzip
LUCI_PKGARCH:=all

# LuCI caches views by firmware version. Give standalone package upgrades a fresh URL.
NEXT_RESOURCES=$(PKG_BUILD_DIR)/htdocs/luci-static/resources
NEXT_VIEW=easytier-next-$(subst .,-,$(PKG_VERSION))-r$(PKG_RELEASE)
define Build/Prepare/luci-app-easytier-next
	mv $(NEXT_RESOURCES)/view/easytier-next.js $(NEXT_RESOURCES)/view/$(NEXT_VIEW).js
	$(SED) 's/"path": "easytier-next"/"path": "$(NEXT_VIEW)"/' $(PKG_BUILD_DIR)/root/usr/share/luci/menu.d/luci-app-easytier-next.json
	$(SED) 's/easytier-next.css/easytier-next.css?v=$(NEXT_VIEW)/' $(NEXT_RESOURCES)/view/$(NEXT_VIEW).js
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
