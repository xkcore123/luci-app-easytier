include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-easytier-next
PKG_VERSION:=0.1.0
PKG_RELEASE:=1

include $(INCLUDE_DIR)/package.mk

define Package/luci-app-easytier-next
	SECTION:=luci
	CATEGORY:=LuCI
	TITLE:=Lightweight EasyTier dashboard for modern LuCI
	DEPENDS:=+luci-base +rpcd-mod-ucode +ucode-mod-fs +ucode-mod-uci +ucode-mod-uloop
	PKGARCH:=all
endef

define Package/luci-app-easytier-next/install
	$(INSTALL_DIR) $(1)/www/luci-static/resources/view
	$(INSTALL_DATA) ./htdocs/luci-static/resources/view/easytier-next.js $(1)/www/luci-static/resources/view/
	$(INSTALL_DIR) $(1)/www/luci-static/resources
	$(INSTALL_DATA) ./htdocs/luci-static/resources/easytier-next.css $(1)/www/luci-static/resources/
	$(INSTALL_DIR) $(1)/usr/share/rpcd/ucode
	$(INSTALL_DATA) ./root/usr/share/rpcd/ucode/luci.easytier-next $(1)/usr/share/rpcd/ucode/
	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DATA) ./root/usr/share/rpcd/acl.d/luci-app-easytier-next.json $(1)/usr/share/rpcd/acl.d/
	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(INSTALL_DATA) ./root/usr/share/luci/menu.d/luci-app-easytier-next.json $(1)/usr/share/luci/menu.d/
endef

$(eval $(call BuildPackage,luci-app-easytier-next))
