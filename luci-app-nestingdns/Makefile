# SPDX-License-Identifier: GPL-3.0-only
include $(TOPDIR)/rules.mk

LUCI_TITLE:=LuCI support for NestingDNS
LUCI_DESCRIPTION:=AdGuard Home + MosDNS + SmartDNS three-layer DNS, orchestrated as one service
LUCI_DEPENDS:=+luci-base +adguardhome +mosdns +smartdns +curl +ca-bundle +zoneinfo-asia
LUCI_PKGARCH:=all
PKG_LICENSE:=GPL-3.0-only
PKG_MAINTAINER:=217heidai

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
