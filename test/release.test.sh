#!/bin/bash
# Publishing a beta and making it the regular release, with a stand-in for GitHub's gh command.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); W=$(mktemp -d); cd "$W"; mkdir bin app out
export GH_LOG="$W/log" GITHUB_REPOSITORY=o/r GITHUB_SHA=abc PATH="$W/bin:$PATH" HAVE=""
cat > bin/gh <<'G'
#!/bin/bash
echo "$*" >> "$GH_LOG"
case "$1 $2" in
  "release view") [[ " $HAVE " == *" $3 "* ]];;
  "api -X") cat > "$GH_LOG.patch";;
  "api repos"*) cat releases.json;;
esac
G
chmod +x bin/gh; fail() { echo "FAIL: $1"; cat "$GH_LOG"; exit 1; }
printf '2.10.0\n- ten\n\n2.9.0\n- nine\n\n2.8.0\n- eight\n' > app/CHANGES.txt
git init -q; git add app; git -c user.name=t -c user.email=t@t commit -qm x; git tag v2.10.0; git tag v2.9.0
# publishing
for f in PC-Workbench-v2.10.0.zip pc-workbench-update-v2.10.0.zip; do echo x > "out/$f"; done
(cd out && sha256sum ./*.zip > SHA256SUMS.txt); echo '{"version":"2.10.0"}' > out/update.json; export VER=2.10.0
bash "$ROOT/build/publish-beta.sh" out > /dev/null
grep -q '^release create v2.10.0 .*--prerelease' "$GH_LOG" || fail 'a new version is a pre-release'
grep -q '^release create beta .*--prerelease' "$GH_LOG" && grep -q '^release upload beta out/update.json --clobber' "$GH_LOG" || fail 'the beta address'
grep -q -- '- ten' notes.md && ! grep -q -- '- nine' notes.md || fail 'notes of a beta'
: > "$GH_LOG"; HAVE="v2.10.0 beta" bash "$ROOT/build/publish-beta.sh" out > /dev/null; ! grep -q 'release create' "$GH_LOG" && grep -q 'upload beta' "$GH_LOG" || fail 'running it again'
echo damaged >> out/PC-Workbench-v2.10.0.zip; : > "$GH_LOG"; ! bash "$ROOT/build/publish-beta.sh" out > /dev/null 2>&1 && [ ! -s "$GH_LOG" ] || fail 'a damaged package is not published'
# making it regular
r() { echo "{\"id\":$1,\"tag_name\":\"$2\",\"prerelease\":$3,\"draft\":${4:-false},\"body\":\"**This is a beta.** x\\r\\n\\r\\nhello\"}"; }
{ r 1 v2.8.0 false; r 2 v2.9.0 true; r 3 v2.10.0 true; r 4 mac-v1.1.3 false; r 5 mac-v1.2.0 true; r 6 mac-ci false true; r 7 beta true; r 8 v2.7.5 true; } | jq -s . > releases.json
go() { : > "$GH_LOG"; rm -f "$GH_LOG.patch"; bash "$ROOT/build/promote.sh" "$@" > said; }
go windows ''; grep -q 'releases/3 ' "$GH_LOG" || fail 'picks 2.10.0 over 2.9.0'
jq -e '.prerelease == false and .make_latest == "true" and .name == "PC Workbench 2.10.0" and (.body | contains("- ten") and contains("- nine") and (contains("- eight") | not) and (contains("beta") | not))' "$GH_LOG.patch" > /dev/null || fail "windows: $(cat "$GH_LOG.patch")"
go windows v2.9.0; grep -q 'releases/2 ' "$GH_LOG" && jq -e '.body | contains("- ten") | not' "$GH_LOG.patch" > /dev/null || fail 'a chosen version'
go mac ''; grep -q 'releases/5 ' "$GH_LOG" && jq -e '.make_latest == "false" and .body == "hello\n"' "$GH_LOG.patch" > /dev/null || fail "mac: $(cat "$GH_LOG.patch")"
for bad in 2.7.5 2.8.0 3.0.0 '2.9.0;x'; do ! go windows "$bad" && [ ! -e "$GH_LOG.patch" ] || fail "refuses $bad"; done
echo 'release scripts: all passed'
