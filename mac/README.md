# Mac Workbench

The Mac version of PC Workbench: check a Mac's health, back it up, repair it, update it and set it up. One app for Apple silicon (M series) and Intel, on macOS 13 or newer.

## Install

1. Open the `.dmg` and drag **Mac Workbench** onto Applications, or onto a USB drive.
2. Open it. macOS says it can't check the app, because it isn't signed with a paid Apple developer account. Choose **Done**.
3. Open **System Settings > Privacy & Security**, scroll down and choose **Open Anyway**.

On a USB drive, everything it saves stays next to the app in `Mac Workbench Data`. Otherwise it's in `~/Library/Application Support/Mac Workbench`.

## What it does

- **Guide:** walks through a new Mac, a Mac in use, or getting ready to erase one
- **Health check:** drive, free space, memory pressure, kernel panics, app crashes, sudden shutdowns, battery, FileVault, Gatekeeper, System Integrity Protection, Time Machine and whether a company still manages it, with a report you can save
- **Hardware tests:** keyboard, mouse and trackpad, dead pixels, speakers, microphone and battery
- **Repairs:** First Aid, DNS, Wi-Fi, Dock and Finder, Spotlight, sound, Bluetooth, printing, clock and Rosetta, plus steps for safe mode, Apple Diagnostics and Recovery
- **Backup:** copies the signed-in person's files to another drive, checks the copy, and puts it back after erasing or on a new Mac without replacing anything
- **Tools:** downloads and opens 17 tools, and gets full macOS installers from Apple
- **Updates:** macOS, and most apps from outside the App Store
- **Set up and tidy:** installs the usual apps, removes apps with their leftovers, shows which apps are Intel only, manages startup items, cleans up junk and views app caches
- **Disk space:** scans a drive or folder and shows what's using the room, as a ring chart, a sorted list and file types. It can move the owner's own files to the Trash, never macOS or app files

## How it stays safe

- It runs as a normal app. When a repair needs an administrator, macOS asks for the password itself.
- Downloads come from each maker, using [Homebrew's public list](https://formulae.brew.sh/) of addresses. Every one must be signed by a known developer and accepted by macOS. An update must be signed by the same developer as the installed app.
- Removed apps go to the Trash.
- macOS keeps the Trash and some crash reports private until you turn on **Full Disk Access**. Everything else works without it. Because the app isn't signed with a paid account, macOS may ask for permissions again after each update.

## Build and test

```
node --test mac/test/*.test.js            # anywhere
npx electron mac/dev/fake.js              # see the pages with made-up readings, anywhere
cd mac/build && npm install && node build.js   # on a Mac: builds the .dmg
```

`mac/dev/live.js` tries every feature for real, so it only runs on a throwaway Mac. GitHub runs it on Apple silicon and Intel Macs for each push to `mac-app`.

A Mac release is tagged `mac-vX.Y.Z`, holds the `.dmg` and `mac-update.json`, and must not be marked as the latest release, because the Windows app looks there for its own updates.

To publish: once the test run passes, put its version and checksum in `mac/release/mac-update.json`, update `mac/release/notes.md`, and push. `mac-release.yml` publishes it as a beta (a GitHub pre-release), which only copies with **Get beta versions** on are offered. The **Make a beta the regular release** workflow then offers the same download to everyone.
