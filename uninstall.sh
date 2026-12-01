#!/bin/sh
# Removes what install.sh added: the two links, the applications-menu entry and its icon.
# Your settings (~/.config/claudess) are kept unless you pass --purge. This folder is not touched.
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
BIN="${XDG_BIN_HOME:-$HOME/.local/bin}"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/scalable/apps/claudess.svg"
CONF="${XDG_CONFIG_HOME:-$HOME/.config}/claudess"

for name in claudess claudess-web; do
  link="$BIN/$name"
  # only remove a link that points into this folder; never someone else's file
  if [ -L "$link" ]; then
    case "$(readlink "$link")" in
      "$HERE"/*) rm -f "$link"; echo "Removed  $link" ;;
      *) echo "Kept     $link (it points somewhere else)" ;;
    esac
  fi
done
if [ -f "$APPS/claudess.desktop" ]; then rm -f "$APPS/claudess.desktop"; echo "Removed  the applications-menu entry"; fi
if [ -f "$ICON" ]; then rm -f "$ICON"; echo "Removed  the icon"; fi
if [ "${1:-}" = "--purge" ] && [ -d "$CONF" ]; then rm -rf "$CONF"; echo "Removed  $CONF"; fi
echo "Done."
