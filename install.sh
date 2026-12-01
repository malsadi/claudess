#!/bin/sh
# Installs claudess for the current user: links the commands into ~/.local/bin and, on a Linux
# desktop, adds a launcher to the applications menu. Nothing is downloaded and nothing needs sudo.
#
#   ./install.sh               install
#   ./install.sh --no-desktop  install without the applications-menu entry
#   ./uninstall.sh             remove again
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
BIN="${XDG_BIN_HOME:-$HOME/.local/bin}"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICONS="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/scalable/apps"
DESKTOP=1
for arg in "$@"; do
  case "$arg" in
    --no-desktop) DESKTOP=0 ;;
    -h|--help) sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "install.sh: unknown option $arg" >&2; exit 2 ;;
  esac
done

say() { printf '%s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }
# link SRC DEST: never replaces a file or a link that is not from this folder
link() {
  if [ -e "$2" ] || [ -L "$2" ]; then
    case "$(readlink "$2" 2>/dev/null || true)" in
      "$HERE"/*) ;;
      *) say "Stopped    $2 already exists and is not from this folder. Move it away, then run install.sh again."; exit 1 ;;
    esac
  fi
  ln -sf "$1" "$2"
}

# ---- what is on this computer ----------------------------------------------------------------
if ! have node; then
  say "Node was not found. claudess needs Node 18 or newer: https://nodejs.org"
  exit 1
fi
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$NODE_MAJOR" -lt 18 ]; then
  say "Node $NODE_MAJOR is too old. claudess needs Node 18 or newer."
  exit 1
fi
have claude || say "Note: the 'claude' command was not found. Install Claude Code to follow real sessions; the sample works without it."

WINDOW=0
if [ "$(uname -s)" = "Linux" ] && have python3 && python3 - <<'PY' >/dev/null 2>&1
import gi
gi.require_version("Gtk", "3.0"); gi.require_version("Vte", "2.91")
try:
    gi.require_version("WebKit2", "4.1")
except ValueError:
    gi.require_version("WebKit2", "4.0")
from gi.repository import Gtk, Vte, WebKit2
PY
then WINDOW=1; fi

# ---- link the commands -------------------------------------------------------------------------
mkdir -p "$BIN"
chmod +x "$HERE/bin/claudess" "$HERE/bin/claudess-web.js"
link "$HERE/bin/claudess-web.js" "$BIN/claudess-web"
say "Installed  claudess-web   the visuals in your browser (any system)"
if [ "$WINDOW" = 1 ]; then
  link "$HERE/bin/claudess" "$BIN/claudess"
  say "Installed  claudess       Claude Code and the visual in one window (Linux desktop)"
  if [ "$DESKTOP" = 1 ]; then
    mkdir -p "$APPS" "$ICONS"
    cp "$HERE/web/icon.svg" "$ICONS/claudess.svg"
    cat > "$APPS/claudess.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Claudess
Comment=Claude Code with a live visual of the session
Exec="$BIN/claudess"
Path=$HOME
Icon=claudess
Terminal=false
Categories=Development;
EOF
    if have gtk-update-icon-cache; then gtk-update-icon-cache -q -t -f "${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor" 2>/dev/null || true; fi
    say "Added      Claudess to the applications menu"
  fi
else
  say "Skipped    claudess (the one-window version): it needs a Linux desktop with GTK 3, VTE and WebKitGTK."
  say "           Run 'bin/claudess' to see which packages are missing."
fi

case ":$PATH:" in
  *":$BIN:"*) ;;
  *) say ""; say "Add $BIN to your PATH to run the commands by name, for example:"; say "  echo 'export PATH=\"$BIN:\$PATH\"' >> ~/.profile" ;;
esac
say ""
say "Try it:  claudess-web --sample"
