PC WORKBENCH v2.15.0
===================
One app to diagnose, repair, update and set up Windows PCs.
Based on PC Housekeeping 1.3.1, which stays a separate app.

INSTALL (Windows 11)
1. Right-click the zip and choose Extract All.
2. Copy the PC Workbench folder to your PC or a USB drive (not your Rufus stick).
3. Open "PC Workbench.exe" and choose Yes.
   If Windows shows a blue warning, click More info, then Run anyway.
4. On your own PC, open Fix > Tools and choose Download all.
   Already have them? Copy the Tools folder from PC Toolkit instead.
   After that they work with no internet: Open runs a tool from this
   drive, and Install on this PC installs it from this drive.

ON SOMEONE ELSE'S PC
On Home, choose Fix a problem, Set up a new PC or Before you erase and follow
the steps, or do it yourself:
1. Check. It changes no settings.
2. Backup, then open the copy and check a few files.
3. Fix one thing at a time, starting with a restore point.
Ask the owner before using Cache viewer or showing the BitLocker key.

GOOD TO KNOW
- Settings are kept in the Data folder and reports in the Reports folder.
  Reports hold details about people's PCs. Delete them when a job is done.
- If you typed a different account's password for permission, Clean up works on
  that account, not the owner's.
- Win11Debloat is made by Raphire (MIT licence, included in Scripts). The offline
  copy refreshes by itself when the app opens with internet.
- For PCs without internet: Apps > New PC setup > pick apps > Save for offline, on your own
  PC. Then turn on Settings > This is my PC, and saved tools and installers
  update by themselves when you open the app there.
- Offline, updates, new tool downloads and driver checks won't work.
- AMD drivers open AMD's own page. AMD's site doesn't allow direct downloads.
- On laptops, try the PC maker's graphics driver before AMD's or Intel's.
- For normal Intel and AMD PCs. Not for ARM laptops.

UPDATES
The app checks github.com/OrphanSlushies/pc-workbench when it opens and
every 2 minutes after, and asks before updating. You can turn that off in
Settings.
To try new versions early, turn on Settings > Get beta versions.
It keeps the version before. To return to it, use Settings, or open
"Go back to the last version" in this folder if the app won't open.
No internet? Put a newer PC-Workbench zip in the Updates folder instead.

2.15.0
- New: Suggested actions on Home. When the app opens, a quick check looks for Windows updates, driver updates, app updates, junk files and problems, usually in under 30 seconds.
- It's a tick list. Fix now does everything that's ticked, one at a time, and says how each one went. Emptying the Recycle Bin, optional drivers, and drivers that open their maker's installer start unticked.
- If a drive looks like it's failing, nothing is ticked until you choose, so you can back up first.
- Things only you can do, such as a restart or a device with a problem, are listed with a button to the right page.
- The quick check takes the place of checking everything when the app opens. Check everything is still on Home, and Settings can run it on opening too.

2.14.0
- New: Home > Activity lists what PC Workbench has done on a PC, by day: repairs, updates, installs, removed apps, clean ups, backups, drivers, hardware tests and opened tools. Things that didn't work are listed too, marked Check.
- The list is kept on this drive, one for each PC, and is still there when you come back, even after Windows is reinstalled. If you've used the drive on other PCs, you can look at theirs as well.
- It starts with what Health's "Before and after" already had for the PC. Anything older wasn't recorded.
- "Before and after" and saved reports now also list removed apps and cleared app caches.

2.13.1
- Repair Windows files no longer shows a cut-off word such as "Verifi". It shows the step, how far it is and how long it has been running.
- Windows only reports the second step's progress every minute or two, so the number can stand still for a while. The repair is still working.
- Messages from the Home health check no longer show up on the repair card when both run at once.

2.13.0
- Tools work with no internet, two ways. "Open" runs a tool from this drive without installing it, and "Install on this PC" installs it from the copy on this drive. 17 of the 20 tools now do both. The other three only run from the drive, and their row says why.
- Tools saved by an older version need one update on your own PC to get the missing half: use Download all in Fix > Tools, or Update all on Home.
- Installed tools are in the Start menu, and Apps > Installed removes them.
- Updating Snappy Driver Installer Origin keeps the driver packs you downloaded with it. Before, they were deleted.
- Sysinternals downloads from Microsoft directly when winget turns it away.

2.12.0
- Backup no longer lists accounts that belong to Windows itself, such as WsiAccount, under "Whose files" and "Give to". Everyone else is still there, including people who aren't signed in and folders left from old accounts.
- Both lists start on the person who is signed in.

2.11.0
- Startup apps show which ones are running now. Check > Health lists them in groups: running, turned on but not running, turned off, and program not found. Apps > Startup marks the running ones, and saved reports show the same groups.
- Health check counts the same startup apps as Apps > Startup. Before, it also counted entries that belong to Windows' own accounts, such as OneDriveSetup.

2.10.0
- Health check on a Windows 10 PC says whether it can move to Windows 11, and what's in the way if it can't: the processor, TPM 2.0, UEFI startup, memory or drive size. It also points to the extra security updates for PCs that stay on Windows 10.
- Health check shows whether the PC has the new Secure Boot certificates. The old ones ran out in 2026. A PC without the new ones still starts, but can't get new startup security fixes.

2.9.0
- New versions now come out as a beta first, and become the regular release later. To get betas on your own PC, turn on Settings > Updates > Get beta versions. It's off unless you turn it on, and other copies are never offered a beta.

2.8.0
- Workbench asks before it updates itself. When there's a new version, it shows "Update now?" at the top, and nothing changes until you press it. Before, it updated by itself when it opened.
- New versions show up within about 2 minutes while the app is open, instead of up to half an hour.
- Fixes an update sometimes not starting, with the app staying on the old version.

2.7.0
- Finds Discord updates. winget misses them, above all for Discord's newer edition (version 2.0), so Workbench now asks Discord's own update service. It also notices when an update is downloaded but the old version is still open.
- Updating Discord closes it, opens it again and waits until the new version is running. That ends a call, and the list says so before you start.

2.6.0
- Intel driver updates show up in Workbench. Updates > Other drivers compares your Intel Wi-Fi, Bluetooth, network and NPU drivers with the list Intel's own Driver & Support Assistant uses, and Home has a tile for it. You don't need Intel's tool installed.
- Press Download & install to get the driver from Intel. Workbench checks that Intel signed it, then opens Intel's installer.

2.5.2
- Windows updates no longer show a made-up size, such as 90 GB for a monthly update. Windows counts files for every language and feature, and only downloads the ones your PC needs. A size is shown only when Windows gives a real one, as for drivers.
- Updates that are installed but need a restart are listed under "Waiting for a restart", instead of looking like they weren't installed.
- When a Windows update doesn't install, the reason is written under it.
- Health reports name the Windows updates that were installed, and say when one still needs a restart. Before, they only gave a count.
- Security updates are listed first.
- Startup apps show their real icons and plainer names, and say when the program is no longer there. The on/off switches are no longer cut off by a long line.
- Install, download and other buttons no longer spin their icon while they work. Only the round Check and Refresh arrows turn.

2.5.1
- App updates get past more problems: apps installed for one user only (such as FFmpeg), apps that ask for another app you already have in a different form (AltServer and iTunes), and sites that turn winget's downloader away (Blender).
- "Updated" is only shown once Windows lists the new version. Before, an installer that quietly failed still counted, as with Proton Mail.
- Apps like Proton Mail and Discord delete the old version before installing the new one, and end up broken if a file is in use. Workbench now checks first and asks you to close the app.
- When an update doesn't work, the reason is written under the app.

2.5.0
- Optional Windows updates are listed now, the ones Windows Settings shows with "Download & install". They have their own section, are labeled Optional and start unticked, so they're only installed if you pick them.
- Home and the guide still count Windows as up to date when only optional updates are left, and say how many there are.

2.4.0
- New update button at the top of the window. Press it to check for a new version. When there is one, it says "Update to" and the version, and pressing it installs it.
- Looks for new versions every half hour while the app is open, not only when it opens. It never restarts by itself while you're using it, and won't update while something is still running.
- Fixes Workbench holding on to files that belong to Discord and similar apps after a scan, which could stop them updating or being cleaned up until it was closed. Their sizes are right now too.

2.3.1
- Health reports are easier to read: updated apps show their name instead of an id such as "Proton.ProtonMail", and startup programs are listed once each, without the codes browsers add.

2.3.0
- Saved health reports have a dark mode. They follow the PC's own light or dark setting, and a button at the top switches. Printed reports stay light.
- Fixes "Unknown device (code undefined)" in Health check and its report. It showed up on PCs where every device was fine.

2.2.1
- Tidier pages: things line up, menus are no longer see-through, and nothing is cut off in a small window or behind the Back to guide button.
- The Clean look shows guide choices and hardware tests as proper cards instead of gray boxes.

2.2.0
- Put files back: copies a backup into someone's Documents, Pictures and other folders after a wipe or on a new PC. Files already on the PC are never replaced. It reads older backups too.
- Backup finds folders that were moved to another drive, such as Documents on D:, and includes them. Before, they were skipped without a word.
- Backup lists other folders it found, such as C:\QuickBooks, so you can tick the ones to include. It also counts the files it copied against the original.
- Health check says what each blue screen's code usually means, and shows a drive's wear, temperature and hours when the drive reports them.

2.1.0
- Updates are safer: the app keeps the version it replaces. If a new one doesn't open, the old one is put back by itself and that update is skipped.
- Go back to the last version from Settings. If the app won't open at all on some PC, open "Go back to the last version" in the PC Workbench folder.
- New versions are only published after they pass tests on real Windows, including updating from the version before.

2.0.1
- Search waits for the full list of repairs and tools, so pressing Enter right away goes to the right place on a slow USB drive.

2.0.0
- A shorter sidebar: 9 entries instead of 18. Related pages are now tabs across the top, such as Repairs, Tools and Windows USB under Fix. A page opens on the tab you last used.
- Home shows the PC's name and three buttons: Fix a problem, Set up a new PC and Before you erase. The status tiles are underneath.
- Search box at the top of the window, or press Ctrl+K. Type printer, BitLocker or ISO and go straight there. It finds pages, repairs, tools, apps and settings.
- Backup is split in two: Files, and Keys and encryption.
- New Windows USB tab: get the Windows 11 ISO, put it on a stick with Rufus or Ventoy, and add the local account shortcut, in that order.
- A bar along the bottom shows what's running, such as downloads, backups and decrypting, whichever page is open. If a job finishes while you're elsewhere, its result stays there until you've seen it.
- Fixes the mouse test showing an empty box when it was the first hardware test opened.

1.10.0
- New Disk space page, from PC Housekeeping. Scan a drive or folder and see what fills it as a ring chart, a list and a file types chart. Click a folder to go inside it.
- Show any item in File Explorer or move it to the Recycle Bin. Windows, everyone's main folders and the PC Workbench folder are protected, and it warns before touching synced folders like OneDrive.

1.9.1
- Fixes the app not opening at all on some PCs, such as ones using the built-in Administrator account.
- This update downloads the full app once, about 150 MB. Later ones are small again.

1.9.0
- Name each PC, such as "Mom's laptop". Its reports, app lists, battery reports and Windows key go in a folder with that name, in date order.
- Pick names you've used before from a list. The app points out likely typos, so you don't end up with two folders for the same PC.
- The name comes back by itself after Windows is reinstalled on most PCs. Click the name at the top of the window to change or rename it.
- Tools can add a shortcut to your Windows USB stick: press Shift+F10 during setup and type local to use a local account instead of a Microsoft account.
- Error messages are readable now, and signature checks work when the app is started from PowerShell 7.

1.8.0
- Backup now shows which drives are encrypted and can turn encryption off, for a home desktop or a child's PC. It shows the recovery key first and asks before it starts.
- It can also stop Windows from encrypting the PC again by itself. You can undo that on the same page.
- Backup shows the Windows activation key and what to expect after a wipe, and can save it as a text file on this drive.
- PCs managed by a work or school are left alone. The Guide asks whether to keep encryption or turn it off.

1.7.0
- New "Hardware tests" page: keyboard, mouse and trackpad, screen (dead pixels, uneven light, touch), speakers, microphone and battery health.
- Mark each one Works or Has a problem, with a note. Results go in the saved report and the Guide.

1.6.0
- Save a PC's drivers to this drive and put them back after a fresh install, with no internet needed. Also finds saved drivers that fit any device without one, and can keep Intel's Wi-Fi installer ready. See Other drivers.
- New "Before you erase" walkthrough: files, passwords, sign-ins, licenses, drivers and a check of the backup.
- Before and after: the health check and saved report show what changed on the PC and what was done.
- The Guide keeps a separate place for each PC, and rechecks a step before marking it done where it can.
- Graphics drivers has steps for a clean driver install with DDU.

1.5.0
- New "Guide" page: works out whether Windows is freshly installed or already in use, then walks through what this PC needs, in order. Pick a problem, such as Slow or No sound, to put those steps first. Your place is saved if you restart.
- Every tool has a "How to" with short steps.
- Tools can check whether your Windows 11 ISO is the current one, download a new one from Microsoft and verify it.

1.4.0
- New "Saved on this drive" tile on Overview: one button updates every saved tool and installer, and downloads only the ones with a newer version.
- Mark a PC as yours in Settings and that happens by itself when you open the app there online, at most once a day. It never runs by itself on other PCs.

1.3.0
- New PC setup can save installers on this drive. Without internet, it installs from those copies, after checking they aren't damaged.
- Every app in New PC setup now has a short description. Added .NET 10, which HandBrake needs.
- Removed the licence badges and notes.

1.2.0
- Updates itself: each time it opens with internet, it checks GitHub, downloads a newer version and restarts into it. It won't restart once you've started a repair, install, backup or clean-up.
- Refreshes the offline Win11Debloat copy by itself, at most once a day.
- Both can be turned off in Settings.

1.1.0
- Win11Debloat now works without internet. If its site can't be reached, the app offers to run a saved copy (2026.12.09), checked against its author's checksum first.
- New "Update offline copy" button on the New PC setup page.

1.0.0
- First version, based on PC Housekeeping 1.3.1. Everything it does is here.
- New Health check: drives, memory, crashes, devices, security, encryption and internet, with a report you can save.
- Graphics drivers now checks AMD and Intel as well as NVIDIA. Downloaded drivers must be signed by their maker.
- New Repairs, Backup, Tools and New PC setup pages.
- Settings stay in the app's own folder, so it runs from a USB drive.
- Clean up leaves crash files alone unless you tick them. Cache viewer asks before it scans.
