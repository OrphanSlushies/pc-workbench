# PC Workbench

A portable Windows 11 app for the person everyone calls when their PC breaks. Check a PC's health, back it up, repair it, update it and set it up, all from one app on a USB drive.

![Home page](screenshots/overview.jpg)

**[Download the latest version](https://github.com/OrphanSlushies/pc-workbench/releases/latest)** (get `PC-Workbench-vX.Y.Z.zip`)

**On a Mac?** [Download Mac Workbench 1.1.3](https://github.com/OrphanSlushies/pc-workbench/releases/tag/mac-v1.1.3), or [read about it below](#mac-workbench).

> This is an early release. Try it on your own PC before using it on someone else's, and please [report problems](https://github.com/OrphanSlushies/pc-workbench/issues).

## What it does

**Find your way**
- **Suggested actions:** a quick check when the app opens lists updates, drivers, junk files and problems, and Fix now does everything you tick
- Home has three starting points: fix a problem, set up a new PC, or get ready to erase one
- Search with Ctrl+K: type `printer`, `BitLocker` or `ISO` and go straight there
- Downloads, backups and decrypting show in a bar along the bottom, whichever page is open

**Guided setup and repair**
- Works out whether Windows is fresh or already in use, checks what the PC needs and walks through it step by step
- A "Before you erase" checklist: files, passwords, sign-ins, licenses and drivers
- Short how-to steps for every tool
- **Hardware tests:** keyboard, mouse and trackpad, dead pixels, speakers, microphone and battery health
- **Named PCs:** reports go in a folder for each PC, such as "Mom's laptop", with a list of earlier names to pick from
- **Before and after:** the report lists what changed and what was done
- **Activity:** a list of everything the app has done on each PC, kept on your drive

**Diagnose and fix**
- **Health check:** drives, free space, memory, blue screens, sudden shutdowns, device problems, antivirus, encryption, Secure Boot certificates, whether a Windows 10 PC can move to Windows 11, and internet, with a report you can save
- **Repairs:** Windows files, Windows Update, network, printers, sound, clock, Store and more
- **Backup:** copies someone's personal files to another drive, including folders they moved off C:, and puts them back after a wipe
- **BitLocker key:** shows the recovery key so the owner can write it down
- **Windows key:** shows the activation key and whether Windows should reactivate by itself after a wipe
- **Drive encryption:** see what's encrypted, and turn it off for a home desktop or a child's PC
- **Tools:** keeps 20 free tools on your drive, such as CrystalDiskInfo, Sysinternals, BlueScreenView, TestDisk, Rufus and Ventoy. With no internet, open them from the drive or install them on the PC
- **Drivers:** save a PC's drivers and put them back after a fresh install, offline
- **Windows 11 ISO:** checks for a newer one, downloads it from Microsoft and verifies it
- **Local account setup:** adds a shortcut to a Windows USB stick, so typing `local` during setup skips the Microsoft account

**Update**
- Windows Update (optional updates too), app updates through winget, and driver updates
- Graphics drivers compared with the latest from NVIDIA, AMD and Intel

**Set up and tidy**
- Install the usual apps on a new PC in one go, or save their installers on the USB drive for PCs without internet
- Remove Windows clutter with [Win11Debloat](https://github.com/Raphire/Win11Debloat), with a saved copy for PCs without internet
- **Disk space:** see what's filling a drive as a ring chart and a list, and go into any folder
- Uninstall apps with their leftovers, manage startup apps, clean up junk files and view app caches

## Screenshots

Taken with sample data.

### Home and search

| | |
|---|---|
| ![Search for a page, repair, tool or app](screenshots/search.jpg)<br>Search for a page, repair, tool or app | ![Running jobs along the bottom](screenshots/running-jobs.jpg)<br>Running jobs along the bottom |

### Guided setup and repair

| | |
|---|---|
| ![Fix a problem: say what's wrong](screenshots/fix-a-problem.jpg)<br>Fix a problem: say what's wrong |  |
| ![Pick a walkthrough, or say what's wrong](screenshots/guide-start.jpg)<br>Pick a walkthrough, or say what's wrong | ![One step at a time, with what it found](screenshots/guide.jpg)<br>One step at a time, with what it found |
| ![The checklist before a wipe](screenshots/before-you-erase.jpg)<br>The checklist before a wipe | ![Short how-to steps for every tool](screenshots/tool-how-to.jpg)<br>Short how-to steps for every tool |

### Hardware tests

| | |
|---|---|
| ![Keyboard: dead, stuck and double-typing keys](screenshots/keyboard-test.jpg)<br>Keyboard: dead, stuck and double-typing keys | ![Mouse and trackpad: buttons, scrolling and dead spots](screenshots/mouse-test.jpg)<br>Mouse and trackpad: buttons, scrolling and dead spots |
| ![Screen: dead pixels, light leaks and touch](screenshots/screen-test.jpg)<br>Screen: dead pixels, light leaks and touch | ![Speakers: left, right and buzzing](screenshots/speaker-test.jpg)<br>Speakers: left, right and buzzing |
| ![Battery: how much charge it still holds](screenshots/battery-health.jpg)<br>Battery: how much charge it still holds |  |

### Diagnose and fix

| | |
|---|---|
| ![Health check, with before and after](screenshots/health-check.jpg)<br>Health check, with before and after | ![Repairs](screenshots/repairs.jpg)<br>Repairs |
| ![Back up someone's files](screenshots/backup.jpg)<br>Back up someone's files | ![Recovery key, Windows key and encryption](screenshots/keys-and-encryption.jpg)<br>Recovery key, Windows key and encryption |
| ![Tools](screenshots/tools.jpg)<br>Tools | ![Make a Windows USB stick](screenshots/windows-usb.jpg)<br>Make a Windows USB stick |
| ![Turning off encryption](screenshots/turn-off-encryption.jpg)<br>Turning off encryption | ![A folder of reports for each PC](screenshots/name-pc.jpg)<br>A folder of reports for each PC |
| ![Setting up Windows with a local account](screenshots/local-account.jpg)<br>Setting up Windows with a local account |  |

### Drivers and updates

| | |
|---|---|
| ![NVIDIA, AMD and Intel graphics drivers](screenshots/graphics-drivers.jpg)<br>NVIDIA, AMD and Intel graphics drivers | ![Steps for a clean driver install](screenshots/clean-driver-install.jpg)<br>Steps for a clean driver install |
| ![Save drivers and put them back offline](screenshots/drivers.jpg)<br>Save drivers and put them back offline | ![Windows Update](screenshots/windows-update.jpg)<br>Windows Update |
| ![App updates](screenshots/app-updates.jpg)<br>App updates |  |

### Set up and tidy

| | |
|---|---|
| ![Install the usual apps in one go](screenshots/new-pc-setup.jpg)<br>Install the usual apps in one go | ![Uninstall apps and their leftovers](screenshots/installed-apps.jpg)<br>Uninstall apps and their leftovers |
| ![See what fills a drive](screenshots/disk-space.jpg)<br>See what fills a drive |  |
| ![Startup apps](screenshots/startup-apps.jpg)<br>Startup apps | ![Clean up](screenshots/clean-up.jpg)<br>Clean up |
| ![Light style](screenshots/light-style.jpg)<br>Light style |  |

## Install

1. Download `PC-Workbench-vX.Y.Z.zip` from the [latest release](https://github.com/OrphanSlushies/pc-workbench/releases/latest).
2. Right-click it and choose **Extract All**.
3. Copy the **PC Workbench** folder to your PC or a USB drive.
4. Open **PC Workbench.exe** and choose **Yes**. If Windows shows a blue warning, click **More info**, then **Run anyway**. The app isn't code-signed, so Windows doesn't recognize it yet.

It needs a normal Intel or AMD PC (not ARM) and administrator permission.

## Mac Workbench

The Mac version, for Apple silicon (M series) and Intel Macs on macOS 13 or newer. It has the health check, hardware tests, guided setup and repair, repairs, backup, tools, macOS and app updates, new Mac setup, clean up and a disk space map, rewritten for the Mac.

> It has only been tried on cloud Macs so far, not on a physical one.

| | |
|---|---|
| ![Overview on a Mac](screenshots/mac-overview.jpg)<br>Overview | ![Health check on a Mac](screenshots/mac-health-check.jpg)<br>Health check |
| ![Battery test on a Mac](screenshots/mac-battery-health.jpg)<br>Battery | ![Repairs on a Mac](screenshots/mac-repairs.jpg)<br>Repairs |
| ![Disk space on a Mac](screenshots/mac-disk-space.jpg)<br>Disk space | |

1. Download `Mac-Workbench-v1.1.3.dmg` from the [Mac release](https://github.com/OrphanSlushies/pc-workbench/releases/tag/mac-v1.1.3), open it and drag Mac Workbench to Applications or a USB drive.
2. Open it and choose **Done** on the warning. The app isn't signed with a paid Apple account.
3. Go to **System Settings > Privacy & Security** and choose **Open Anyway**.

More about it, and how to build it: [mac/README.md](mac/README.md).

## Updates

The app checks this page when it opens and every 2 minutes while it's open. When there's a new version, it asks before updating. Every download is checked against the release's SHA-256 checksum first. It won't update while a repair, install, backup or clean-up is running. You can turn the checks off in **Settings**.

New versions come out as a [beta](https://github.com/OrphanSlushies/pc-workbench/releases/tag/beta) first. Copies only get betas if you turn on **Settings > Get beta versions**. The rest wait until a beta becomes the regular release.

It keeps the version it replaces. If a new version doesn't open, the old one is put back by itself. You can also go back in **Settings**, or with **Go back to the last version** in the app's folder if the app won't open on some PC.

To keep the saved tools and installers current too, turn on **Settings > This is my PC** on your own computer. They then update by themselves when you open the app there. On other PCs, that only happens if you press **Update all**.

## Good to know

- Make a backup and a restore point before repairs, and ask the owner first.
- Settings, reports and tools stay in the app's own folder.
- The app sends no information about the PC to its author. It contacts GitHub, Microsoft, NVIDIA, AMD, Intel and winget sources to check for updates and download things.

## Build it yourself

On Linux with Node 22, `zip` and `unzip`: save [Electron 45.8.2 for win32-x64](https://github.com/electron/electron/releases/tag/v45.8.2) as `build/electron.zip`, run `npm ci` in `build/tools`, then run `build/build.sh`. To publish a release, raise the version in `app/package.json`, add notes to `app/CHANGES.txt` and push to `main`. It's published as a beta (a GitHub pre-release) once the Windows tests pass. To make a beta the regular release, start the **Make a beta the regular release** workflow. It publishes the same files, without building them again. To run the same tests without publishing, start the **Release** workflow on another branch.

## Licence

[MIT](LICENSE). Win11Debloat is made by Raphire and included under its own MIT licence.
