#!/bin/bash
# Development only: records what the Mac commands this app reads really print.
O="$1"; mkdir -p "$O"; cd "$O"
r() { n="$1"; shift; ( "$@" ) > "$n.txt" 2>&1; echo "exit $?" >> "$n.txt"; }
r sw sw_vers
for t in SPHardwareDataType SPMemoryDataType SPStorageDataType SPNVMeDataType SPSerialATADataType SPDisplaysDataType SPPowerDataType SPInstallHistoryDataType SPAudioDataType SPUSBDataType SPBluetoothDataType SPAirPortDataType SPCameraDataType; do r "$t" system_profiler -json $t; done
r apps system_profiler -json SPApplicationsDataType -timeout 60
r duinfo diskutil info -plist /
r dudata diskutil info -plist /System/Volumes/Data
r dulist diskutil list -plist
r apfs diskutil apfs list -plist
r fde fdesetup status
r gate spctl --status
r sip csrutil status
r fw /usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate
r tm tmutil destinationinfo -X
r tml tmutil latestbackup
r snaps tmutil listlocalsnapshots /
r su softwareupdate -l
r full softwareupdate --list-full-installers
r diagsys ls -la /Library/Logs/DiagnosticReports
r diaguser ls -la "$HOME/Library/Logs/DiagnosticReports"
r disabled launchctl print-disabled "gui/$(id -u)"
r disabledsys launchctl print-disabled system
r agents bash -c 'ls -la ~/Library/LaunchAgents /Library/LaunchAgents /Library/LaunchDaemons'
r btm sudo -n sfltool dumpbtm
r batt pmset -g batt
r smartbatt ioreg -a -r -c AppleSmartBattery
r last last -5 reboot
r shutdown log show --last 1h --style compact --predicate 'eventMessage contains "Previous shutdown cause"'
r boot sysctl -n kern.boottime hw.memsize machdep.cpu.brand_string hw.optional.arm64
r mp memory_pressure -Q
r swap sysctl vm.swapusage
r enroll profiles status -type enrollment
r sysext systemextensionsctl list
r kext bash -c 'kmutil showloaded --list-only --variant-suffix release 2>/dev/null | grep -v com.apple | head'
r xprotect defaults read /Library/Apple/System/Library/CoreServices/XProtect.bundle/Contents/Info.plist CFBundleShortVersionString
r trash osascript -e 'with timeout of 10 seconds' -e 'tell application "Finder" to count items of trash' -e 'end timeout'
r login osascript -e 'with timeout of 10 seconds' -e 'tell application "System Events" to get the name of every login item' -e 'end timeout'
r lpstat lpstat -o
r rosetta bash -c 'arch -x86_64 /usr/bin/true; echo $?'
r update_ prefs defaults read /Library/Preferences/com.apple.SoftwareUpdate
curl -sSL -o cask.json -w '%{http_code} %{size_download}\n' https://formulae.brew.sh/api/cask.json > caskget.txt 2>&1
