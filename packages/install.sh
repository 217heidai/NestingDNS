#!/bin/sh
# Copy NestingDNS luci packages into an OpenWrt/ImmortalWrt source tree.
# Usage: sh packages/install.sh /path/to/openwrt-tree
set -e
TREE=${1:?usage: install.sh /path/to/openwrt-tree}
SRC=$(cd "$(dirname "$0")/.." && pwd)
[ -f "$TREE/rules.mk" ] || { echo "not an OpenWrt tree: $TREE" >&2; exit 1; }

mkdir -p "$TREE/package/nestingdns"
for pkg in adguardhome mosdns smartdns; do
	rm -rf "$TREE/package/nestingdns/$pkg"
	cp -r "$SRC/packages/$pkg" "$TREE/package/nestingdns/$pkg"
	# same-name feed package would duplicate; drop the feed symlink only
	rm -f "$TREE/package/feeds/packages/$pkg"
done
rm -rf "$TREE/package/nestingdns/luci-app-nestingdns"
cp -r "$SRC/luci-app-nestingdns" "$TREE/package/nestingdns/luci-app-nestingdns"

echo "installed to $TREE/package/nestingdns/:"
ls "$TREE/package/nestingdns"
echo "next: make menuconfig  # Network: adguardhome/mosdns/smartdns, LuCI: luci-app-nestingdns"
