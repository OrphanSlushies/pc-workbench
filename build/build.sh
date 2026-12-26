#!/bin/bash
# Builds PC-Workbench-v<version>.zip. Needs build/electron.zip (Electron 45.8.2 win32-x64)
# and, in build/tools: npm i @electron/asar resedit@1 pe-library
set -e
cd "$(dirname "$0")"
VER=$(node -p "require('../app/package.json').version")
OUT="$(mktemp -d)/PC Workbench"; mkdir -p "$OUT"
unzip -q electron.zip -x 'resources/default_app.asar' -d "$OUT"
find "$OUT/locales" -name '*.pak' ! -name 'en-US.pak' -delete
mv "$OUT/electron.exe" "$OUT/PC Workbench.exe"
node tools/node_modules/@electron/asar/bin/asar.mjs pack ../app "$OUT/resources/app.asar"
node tools/patch-exe.js "$OUT/PC Workbench.exe" icon.ico "$VER"
# Raise this number when the exe itself changes, so older copies download the full zip once
SHELL_NO=2; printf %s "$SHELL_NO" > "$OUT/resources/shell.txt"
mkdir -p "$OUT/Tools" "$OUT/Installers" "$OUT/Drivers" "$OUT/Reports" "$OUT/My Apps" "$OUT/Windows ISO" "$OUT/Updates" "$OUT/Scripts"
cp -r Scripts/. "$OUT/Scripts/"
cp ../LICENSE "$OUT/PC Workbench LICENSE.txt"
sed 's/$/\r/' ../README.txt > "$OUT/README.txt"
mkdir -p out
(cd "$(dirname "$OUT")" && zip -qr -9 "$OLDPWD/out/PC-Workbench-v$VER.zip" "PC Workbench")
# Small update zip: the app itself and Scripts, without Electron
UPD="$(mktemp -d)"; mkdir -p "$UPD/resources"
cp "$OUT/resources/app.asar" "$UPD/resources/"; cp -r "$OUT/Scripts" "$UPD/"; cp ../app/CHANGES.txt "$UPD/"
(cd "$UPD" && zip -qr -9 "$OLDPWD/out/pc-workbench-update-v$VER.zip" .)
# The app reads update.json to pick a file and check its SHA-256
(cd out && VER="$VER" ELECTRON="$(tr -d 'v\r\n' < "$OUT/version")+$SHELL_NO" node -e '
const fs=require("fs"),c=require("crypto"),v=process.env.VER,h=f=>c.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const F=[`pc-workbench-update-v${v}.zip`,`PC-Workbench-v${v}.zip`],s=Object.fromEntries(F.map(f=>[f,h(f)]));
fs.writeFileSync("update.json",JSON.stringify({version:v,electron:process.env.ELECTRON,sha256:s},null,2));
fs.writeFileSync("SHA256SUMS.txt",F.map(f=>`${s[f]}  ${f}\n`).join(""));')
echo "$OUT"
