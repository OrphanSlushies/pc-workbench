#!/bin/bash
# Installs the disk image the way a person would, opens the app and checks that it's alive. Usage: packaged.sh file.dmg outdir
set -eu
APP="/Applications/Mac Workbench.app"; KIT="$HOME/Library/Application Support/Mac Workbench"
hdiutil attach -nobrowse -readonly -mountpoint /tmp/mwdmg "$1" >/dev/null; ls /tmp/mwdmg; ditto "/tmp/mwdmg/Mac Workbench.app" "$APP"; hdiutil detach /tmp/mwdmg >/dev/null
uname -m; lipo -archs "$APP/Contents/MacOS/Mac Workbench"; codesign --verify --deep --strict "$APP" && echo signature ok; spctl --assess --type execute "$APP" 2>&1 || true; plutil -p "$APP/Contents/Info.plist" | grep -E "Version|Identifier|UsageDesc"
open -n "$APP"; for i in $(seq 1 60); do sleep 1; [ -f "$KIT/Data/casks.json" ] && break; done
echo "ready after $i s"; ps -axo comm | grep -c "Mac Workbench" ; ls -R "$KIT" | head -30; sleep 5; screencapture -x "$2/desktop.png" || true
test -f "$KIT/Data/casks.json"
osascript -e 'quit app "Mac Workbench"' || pkill -f "Mac Workbench.app" ; sleep 3; pgrep -f "Mac Workbench.app" && echo "still running" || echo "quit cleanly"
