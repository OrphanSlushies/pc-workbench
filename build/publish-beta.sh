#!/bin/bash
# Publishes the package in folder $1 as a beta: a pre-release of its own, plus its update.json in the release "beta", where copies
# that asked for betas look. Can be run again if it stopped halfway. Needs gh, VER and GITHUB_SHA.
set -euo pipefail
OUT=$1
(cd "$OUT" && sha256sum -c SHA256SUMS.txt)
test "$(jq -r .version "$OUT/update.json")" = "$VER"
if ! gh release view "v$VER" >/dev/null 2>&1; then
  { printf '**This is a beta.** Regular copies are not offered it.\n\n'
    awk 'NR>1 && /^[0-9]+\.[0-9]+\.[0-9]+$/ {exit} NR>1' app/CHANGES.txt
    printf '\n**New here?** Download **PC-Workbench-v%s.zip**. The other files are for the app'"'"'s own updater.\n' "$VER"; } > notes.md
  gh release create "v$VER" --target "$GITHUB_SHA" --prerelease --title "PC Workbench $VER beta" --notes-file notes.md \
    "$OUT/PC-Workbench-v$VER.zip" "$OUT/pc-workbench-update-v$VER.zip" "$OUT/update.json" "$OUT/SHA256SUMS.txt"
fi
NOTES="The newest beta is [PC Workbench $VER](https://github.com/$GITHUB_REPOSITORY/releases/tag/v$VER). The app looks here when **Settings > Get beta versions** is on."
gh release view beta >/dev/null 2>&1 || gh release create beta --target "$GITHUB_SHA" --prerelease --title "Newest beta" --notes "$NOTES"
gh release upload beta "$OUT/update.json" --clobber
gh release edit beta --prerelease --notes "$NOTES"
