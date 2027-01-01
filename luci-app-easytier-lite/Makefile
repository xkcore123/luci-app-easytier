include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-easytier-lite
PKG_VERSION:=0.1.0
PKG_RELEASE:=8

LUCI_TITLE:=easytier-lite - EasyTier dashboard for modern LuCI
LUCI_DEPENDS:=+luci-base +kmod-tun +rpcd-mod-ucode +rpcd-mod-file +ucode-mod-fs +ucode-mod-uci +ucode-mod-ubus +ucode-mod-rtnl +ucode-mod-uloop +curl +ca-bundle +unzip
LUCI_PKGARCH:=all
# csstidy drops @container guards and applies mobile rules on desktop.
LUCI_MINIFY_CSS:=0

define Package/$(PKG_NAME)/conffiles
/etc/config/easytier_lite
/etc/easytier-lite/
endef

# LuCI caches views by firmware version. Give standalone package upgrades a fresh URL.
LITE_RESOURCES=$(PKG_BUILD_DIR)/htdocs/luci-static/resources
LITE_VIEW=easytier-lite-$(subst .,-,$(PKG_VERSION))-r$(PKG_RELEASE)
define Build/Prepare/luci-app-easytier-lite
	chmod 755 $(PKG_BUILD_DIR)/root/etc/init.d/easytier-lite
	mv $(LITE_RESOURCES)/view/easytier-lite.js $(LITE_RESOURCES)/view/$(LITE_VIEW).js
	mv $(LITE_RESOURCES)/easytier-lite.css $(LITE_RESOURCES)/$(LITE_VIEW).css
	$(SED) 's/"path": "easytier-lite"/"path": "$(LITE_VIEW)"/' $(PKG_BUILD_DIR)/root/usr/share/luci/menu.d/luci-app-easytier-lite.json
	$(SED) 's/easytier-lite[.]css/$(LITE_VIEW).css/' $(LITE_RESOURCES)/view/$(LITE_VIEW).js
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
