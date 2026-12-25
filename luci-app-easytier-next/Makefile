include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-easytier-next
PKG_VERSION:=0.1.0
PKG_RELEASE:=6

LUCI_TITLE:=Lightweight EasyTier dashboard for modern LuCI
LUCI_DEPENDS:=+luci-base +kmod-tun +rpcd-mod-ucode +rpcd-mod-file +ucode-mod-fs +ucode-mod-uci +ucode-mod-ubus +ucode-mod-rtnl +ucode-mod-uloop +curl +ca-bundle +unzip
LUCI_PKGARCH:=all
# csstidy drops @container guards and applies mobile rules on desktop.
LUCI_MINIFY_CSS:=0

define Package/$(PKG_NAME)/conffiles
/etc/config/easytier_next
/etc/easytier-next/
endef

# LuCI caches views by firmware version. Give standalone package upgrades a fresh URL.
NEXT_RESOURCES=$(PKG_BUILD_DIR)/htdocs/luci-static/resources
NEXT_VIEW=easytier-next-$(subst .,-,$(PKG_VERSION))-r$(PKG_RELEASE)
define Build/Prepare/luci-app-easytier-next
	chmod 755 $(PKG_BUILD_DIR)/root/etc/init.d/easytier-next
	mv $(NEXT_RESOURCES)/view/easytier-next.js $(NEXT_RESOURCES)/view/$(NEXT_VIEW).js
	mv $(NEXT_RESOURCES)/easytier-next.css $(NEXT_RESOURCES)/$(NEXT_VIEW).css
	$(SED) 's/"path": "easytier-next"/"path": "$(NEXT_VIEW)"/' $(PKG_BUILD_DIR)/root/usr/share/luci/menu.d/luci-app-easytier-next.json
	$(SED) 's/easytier-next[.]css/$(NEXT_VIEW).css/' $(NEXT_RESOURCES)/view/$(NEXT_VIEW).js
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
