#!/bin/bash
# Makes a beta the regular release, with the very files that were tested. Usage: promote.sh windows|mac [version], newest beta if left out.
# Needs gh, GITHUB_REPOSITORY and a checkout with its tags.
set -euo pipefail
case "$1" in windows) P=v NAME="PC Workbench" LATEST=true;; mac) P=mac-v NAME="Mac Workbench" LATEST=false;; *) echo "windows or mac?"; exit 1;; esac
ALL=$(gh api "repos/$GITHUB_REPOSITORY/releases?per_page=100")
# newest first; "want" is true for betas and false for regular releases
list() { jq -r --arg p "$P" --argjson want "$1" '[.[] | select(.draft == false and .prerelease == $want) | .tag_name | select(test("^" + $p + "[0-9]+\\.[0-9]+\\.[0-9]+$")) | ltrimstr($p)] | sort_by(split(".") | map(tonumber)) | reverse | .[]' <<< "$ALL"; }
BETAS=$(list true) REGULAR=$(list false | sed -n 1p)
VER=${2:-$(sed -n 1p <<< "$BETAS")}; VER=${VER#"$P"}
if [ -z "$VER" ] || ! grep -qxF -- "$VER" <<< "$BETAS"; then echo "There is no $NAME beta ${VER:-to release}."; exit 1; fi
if [ -n "$REGULAR" ] && [ "$(printf '%s\n' "$REGULAR" "$VER" | sort -V | tail -1)" != "$VER" ]; then echo "$NAME $REGULAR is already out, and newer than $VER."; exit 1; fi
REL=$(jq --arg t "$P$VER" '.[] | select(.tag_name == $t)' <<< "$ALL")
if [ "$1" = windows ]; then
  # everything new since the last regular release, not only since the beta before
  { git show "v$VER:app/CHANGES.txt" | awk -v ver="$VER" -v last="$REGULAR" '$0 == last {exit} $0 == ver && !on {on=1; next} on {if ($0 ~ /^[0-9]+\.[0-9]+\.[0-9]+$/) print "**" $0 "**"; else print}'
    printf '\n**New here?** Download **PC-Workbench-v%s.zip**. The other files are for the app'"'"'s own updater.\n' "$VER"; } > notes.md
else
  jq -r .body <<< "$REL" | tr -d '\r' | sed '1{/^\*\*This is a beta\.\*\*/d}' | sed '1{/^$/d}' > notes.md
fi
# The Windows app looks at the "latest" release for its updates, so a Mac release must never be that
jq -n --arg name "$NAME $VER" --rawfile body notes.md --arg latest "$LATEST" '{name: $name, body: $body, prerelease: false, make_latest: $latest}' |
  gh api -X PATCH "repos/$GITHUB_REPOSITORY/releases/$(jq -r .id <<< "$REL")" --input - > /dev/null
echo "$NAME $VER is the regular release now (it was ${REGULAR:-none})."
