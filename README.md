# PC Workbench

A portable Windows 11 app for the person everyone calls when their PC breaks. Check a PC's health, back it up, repair it, update it and set it up, all from one app on a USB drive.

![Overview page](screenshots/overview.jpg)

**[Download the latest version](https://github.com/OrphanSlushies/pc-workbench/releases/latest)** (get `PC-Workbench-vX.Y.Z.zip`)

> This is an early release. Try it on your own PC before using it on someone else's, and please [report problems](https://github.com/OrphanSlushies/pc-workbench/issues).

## What it does

**Guided setup and repair**
- Works out whether Windows is fresh or already in use, checks what the PC needs and walks through it step by step
- A "Before you erase" checklist: files, passwords, sign-ins, licenses and drivers
- Short how-to steps for every tool
- **Hardware tests:** keyboard, mouse and trackpad, dead pixels, speakers, microphone and battery health
- **Before and after:** the report lists what changed and what was done

**Diagnose and fix**
- **Health check:** drives, free space, memory, blue screens, sudden shutdowns, device problems, antivirus, encryption and internet, with a report you can save
- **Repairs:** Windows files, Windows Update, network, printers, sound, clock, Store and more
- **Backup:** copies someone's personal files to another drive, and shows their BitLocker recovery key so they can write it down
- **Tools:** downloads and opens 20 free tools, such as CrystalDiskInfo, Sysinternals, BlueScreenView, TestDisk, Rufus and Ventoy
- **Drivers:** save a PC's drivers and put them back after a fresh install, offline
- **Windows 11 ISO:** checks for a newer one, downloads it from Microsoft and verifies it

**Update**
- Windows Update, app updates through winget, and driver updates
- Graphics drivers compared with the latest from NVIDIA, AMD and Intel

**Set up and tidy**
- Install the usual apps on a new PC in one go, or save their installers on the USB drive for PCs without internet
- Remove Windows clutter with [Win11Debloat](https://github.com/Raphire/Win11Debloat), with a saved copy for PCs without internet
- Uninstall apps with their leftovers, manage startup apps, clean up junk files and view app caches

## Screenshots

These use sample data.

| | |
|---|---|
| ![Guided repair](screenshots/guide.jpg) | ![Guided setup start](screenshots/guide-start.jpg) |
| ![Saved drivers](screenshots/drivers.jpg) | ![Before you erase](screenshots/before-you-erase.jpg) |
| ![Keyboard test](screenshots/keyboard-test.jpg) | ![Mouse and trackpad test](screenshots/mouse-test.jpg) |
| ![Health check](screenshots/health-check.jpg) | ![Repairs](screenshots/repairs.jpg) |
| ![Backup](screenshots/backup.jpg) | ![Tools](screenshots/tools.jpg) |
| ![Graphics drivers](screenshots/graphics-drivers.jpg) | ![New PC setup](screenshots/new-pc-setup.jpg) |
| ![Clean up](screenshots/clean-up.jpg) | ![Light style](screenshots/light-style.jpg) |

## Install

1. Download `PC-Workbench-vX.Y.Z.zip` from the [latest release](https://github.com/OrphanSlushies/pc-workbench/releases/latest).
2. Right-click it and choose **Extract All**.
3. Copy the **PC Workbench** folder to your PC or a USB drive.
4. Open **PC Workbench.exe** and choose **Yes**. If Windows shows a blue warning, click **More info**, then **Run anyway**. The app isn't code-signed, so Windows doesn't recognize it yet.

It needs a normal Intel or AMD PC (not ARM) and administrator permission.

## Updates

The app checks this page each time it opens and updates itself. Every download is checked against the release's SHA-256 checksum first. It won't restart once you've started a repair, install, backup or clean-up. You can turn this off in **Settings**.

To keep the saved tools and installers current too, turn on **Settings > This is my PC** on your own computer. They then update by themselves when you open the app there. On other PCs, that only happens if you press **Update all**.

## Good to know

- Make a backup and a restore point before repairs, and ask the owner first.
- Settings, reports and tools stay in the app's own folder.
- The app sends no information about the PC to its author. It contacts GitHub, Microsoft, NVIDIA, AMD, Intel and winget sources to check for updates and download things.

## Build it yourself

On Linux with Node 22, `zip` and `unzip`: save [Electron 45.8.2 for win32-x64](https://github.com/electron/electron/releases/tag/v45.8.2) as `build/electron.zip`, run `npm ci` in `build/tools`, then run `build/build.sh`. To publish a release, raise the version in `app/package.json`, add notes to `app/CHANGES.txt` and push to `main`.

## Licence

[MIT](LICENSE). Win11Debloat is made by Raphire and included under its own MIT licence.
