(() => { const W=(ms)=>new Promise(r=>setTimeout(r,ms)); const no=()=>()=>{};
const tools=[
 {"name":"CrystalDiskInfo","group":"Hardware","id":"CrystalDewWorld.CrystalDiskInfo","arch":"x64","kind":"installer","paid":"Yes","use":"Drive health. Yellow or red means back up now."},
 {"name":"CrystalDiskMark","group":"Hardware","id":"CrystalDewWorld.CrystalDiskMark","arch":"x64","kind":"installer","paid":"Yes","use":"Drive speed test."},
 {"name":"LibreHardwareMonitor","group":"Hardware","id":"LibreHardwareMonitor.LibreHardwareMonitor","arch":"x64","kind":"portable","exe":["LibreHardwareMonitor.exe"],"paid":"Yes","use":"Temperatures, fan speeds, voltages."},
 {"name":"CPU-Z","group":"Hardware","id":"CPUID.CPU-Z","arch":"x64","kind":"installer","paid":"Check","use":"Exact processor, motherboard and memory details."},
 {"name":"Sysinternals Suite","group":"Troubleshooting","id":"Microsoft.Sysinternals.Suite","arch":"x64","kind":"portable","exe":["autoruns64.exe","procexp64.exe","Procmon64.exe","tcpview64.exe"],"paid":"Yes","use":"Autoruns (startup), Process Explorer, Process Monitor, TCPView."},
 {"name":"BlueScreenView","group":"Troubleshooting","id":"NirSoft.BlueScreenView","arch":"x64","type":"zip","kind":"portable","exe":["BlueScreenView.exe"],"paid":"Check","use":"Reads blue screen crash files."},
 {"name":"WinDirStat","group":"Troubleshooting","id":"WinDirStat.WinDirStat","arch":"x64","kind":"installer","paid":"Yes","use":"Shows what is filling a drive."},
 {"name":"Everything","group":"Troubleshooting","id":"voidtools.Everything","arch":"x64","type":"zip","kind":"portable","exe":["Everything.exe"],"paid":"Yes","use":"Finds any file by name instantly."},
 {"name":"Snappy Driver Installer Origin","group":"Drivers","id":"GlennDelahoy.SnappyDriverInstallerOrigin","arch":"x64","kind":"portable","exe":["SDIO_x64_*.exe","SDIO*.exe"],"paid":"Yes","use":"Finds missing drivers. Use the PC maker's site first."},
 {"name":"Display Driver Uninstaller","group":"Drivers","id":"Wagnardsoft.DisplayDriverUninstaller","arch":"x64","kind":"installer","paid":"Check","use":"Removes broken graphics drivers. Run in Safe Mode."},
 {"name":"BleachBit","group":"Cleanup","id":"BleachBit.BleachBit","arch":"x86","kind":"installer","paid":"Yes","use":"Clears junk files. Preview first. Leave passwords unticked."},
 {"name":"Bulk Crap Uninstaller","group":"Cleanup","id":"Klocman.BulkCrapUninstaller","arch":"x86","kind":"installer","paid":"Yes","use":"Removes many programs at once, with leftovers."},
 {"name":"Microsoft Safety Scanner","group":"Malware","id":"Microsoft.SafetyScanner","arch":"x64","kind":"portable","exe":["*.exe"],"paid":"Yes","use":"Second opinion virus scan. Expires after 10 days, so update first."},
 {"name":"AdwCleaner","group":"Malware","id":"Malwarebytes.AdwCleaner","arch":"x86","kind":"portable","exe":["*.exe"],"paid":"No","use":"Removes adware and browser hijackers."},
 {"name":"TestDisk and PhotoRec","group":"Data recovery","id":"CGSecurity.TestDisk","arch":"x64","kind":"portable","exe":["qphotorec_win.exe","testdisk_win.exe"],"paid":"Yes","use":"Recovers deleted files and lost partitions. Save to another drive."},
 {"name":"Angry IP Scanner","group":"Network","id":"angryziber.AngryIPScanner","arch":"x86","kind":"installer","paid":"Yes","use":"Lists devices on a network you have permission to scan."},
 {"name":"WifiInfoView","group":"Network","id":"NirSoft.WifiInfoView","arch":"x64","kind":"portable","exe":["WifiInfoView.exe"],"paid":"Check","use":"Wi-Fi signal strength and crowded channels."},
 {"name":"Rufus","group":"USB and Windows","id":"Rufus.Rufus","arch":"x64","kind":"portable","exe":["*.exe"],"paid":"Yes","use":"Makes a Windows install stick."},
 {"name":"Ventoy","group":"USB and Windows","id":"Ventoy.Ventoy","arch":"x64","kind":"portable","exe":["Ventoy2Disk.exe"],"paid":"Yes","use":"One stick that starts many ISO files."},
 {"name":"7-Zip","group":"USB and Windows","id":"7zip.7zip","arch":"x64","kind":"installer","paid":"Yes","use":"Opens zip, 7z, rar and driver packages."}
]
, apps=[
 {"name":"Firefox","group":"Browsers","id":"Mozilla.Firefox"},
 {"name":"Google Chrome","group":"Browsers","id":"Google.Chrome"},
 {"name":"Brave","group":"Browsers","id":"Brave.Brave"},
 {"name":"LibreOffice","group":"Documents","id":"TheDocumentFoundation.LibreOffice"},
 {"name":"SumatraPDF","group":"Documents","id":"SumatraPDF.SumatraPDF"},
 {"name":"Adobe Acrobat Reader","group":"Documents","id":"Adobe.Acrobat.Reader.64-bit"},
 {"name":"Notepad++","group":"Documents","id":"Notepad++.Notepad++"},
 {"name":"Thunderbird email","group":"Documents","id":"Mozilla.Thunderbird"},
 {"name":"VLC","group":"Media","id":"VideoLAN.VLC"},
 {"name":"HandBrake","group":"Media","id":"HandBrake.HandBrake"},
 {"name":"OBS Studio","group":"Media","id":"OBSProject.OBSStudio"},
 {"name":"7-Zip","group":"Utilities","id":"7zip.7zip"},
 {"name":"Bitwarden","group":"Utilities","id":"Bitwarden.Bitwarden"},
 {"name":"KeePassXC","group":"Utilities","id":"KeePassXCTeam.KeePassXC"},
 {"name":"PowerToys","group":"Utilities","id":"Microsoft.PowerToys"},
 {"name":"ShareX","group":"Utilities","id":"ShareX.ShareX"},
 {"name":"LocalSend","group":"Utilities","id":"LocalSend.LocalSend"},
 {"name":"Zoom","group":"Chat and games","id":"Zoom.Zoom"},
 {"name":"Discord","group":"Chat and games","id":"Discord.Discord"},
 {"name":"Steam","group":"Chat and games","id":"Valve.Steam"},
 {"name":"Visual C++ runtime","group":"Runtimes","id":"Microsoft.VCRedist.2015+.x64"},
 {"name":".NET 8 desktop runtime","group":"Runtimes","id":"Microsoft.DotNet.DesktopRuntime.8"}
]
;
hk.nv.check=async()=>({found:false});
hk.bench={ onProgress:no,onCopy:no,onInstall:no,onDebloatCopy:no, health:async()=>({"findings":[{"level":"fix","text":"C: has only 8% free.","go":"clean"},{"level":"check","text":"Only 4 GB of memory. This is a likely cause of slowness. See Memory below for whether it can be upgraded.","go":""},{"level":"check","text":"C: is encrypted. Make sure the owner has the recovery key before BIOS or hardware changes.","go":"backup"},{"level":"check","text":"Not restarted for 20 days.","go":""}],"tables":[{"title":"Computer","rows":[["Name","SAMPLE-PC"],["Model","HP Laptop"],["Processor","Intel(R) N100"],["Graphics","Intel(R) UHD"],["Windows","Windows 11 Home (build 26300)"],["BIOS","F.20"],["Last start","2026-12-04 22:51:02"]]},{"title":"Memory","rows":[["Slots","1 used of 1 reported"],["DIMM","4 GB, 3200 MT/s, SODIMM (laptop, usually replaceable)"]]},{"title":"Drives","rows":[["C:","8 GB free of 111 GB"]]},{"title":"Startup programs","rows":[["Count","0"],["Names",""]]}],"unread":[]}), report:async()=>'x',
 gpu:async()=>({notebook:true,cards:[{vendor:'AMD',gpu:'AMD Radeon RX 7600',installed:'26.10.1',latest:'26.12.1',newer:true,source:"AMD's driver page",page:'x'},{vendor:'Intel',gpu:'Intel(R) UHD Graphics',installed:'32.0.101.6881',latest:'32.0.101.7095',newer:true,line:'11th to 14th Gen',url:'u',page:'x'}]}),
 repairs:async()=>[{"id":"restore","name":"Create a restore point","desc":"Lets you undo system changes later. Do this first.","icon":"save"},{"id":"files","name":"Repair Windows files","desc":"Runs DISM and SFC. Takes 15 to 45 minutes. Keep the PC plugged in.","icon":"win"},{"id":"update","name":"Reset Windows Update","desc":"Fixes updates that get stuck. The old download folder is kept, renamed.","icon":"refresh","ask":"Reset the Windows Update download folder?"},{"id":"network","name":"Reset network","desc":"Fixes many \"connected, no internet\" problems. Needs a restart.","icon":"net","ask":"Reset network settings? This removes any fixed IP address, and VPN apps may need reinstalling."},{"id":"printer","name":"Clear stuck print jobs","desc":"Empties the print queue and restarts printing.","icon":"print","ask":"Delete every waiting print job?"},{"id":"audio","name":"Restart sound","desc":"Restarts the Windows audio services.","icon":"music"},{"id":"time","name":"Fix the clock","desc":"Syncs with internet time. A wrong clock breaks websites and sign-ins.","icon":"clock"},{"id":"store","name":"Reset Microsoft Store","desc":"Clears the Store cache when apps won't download.","icon":"apps"},{"id":"chkdsk","name":"Check the Windows drive","desc":"Looks for file system errors. Doesn't change anything.","icon":"temp"},{"id":"battery","name":"Battery report","desc":"Shows how much capacity a laptop battery has left.","icon":"power"},{"id":"memtest","name":"Test memory","desc":"Opens the Windows memory test, which restarts the PC.","icon":"chip"},{"id":"bios","name":"Restart into BIOS","desc":"For boot order and hardware settings.","icon":"gear","ask":"Restart into BIOS now? Save your work first. If the drive is encrypted, make sure the recovery key is saved."},{"id":"recovery","name":"Restart into recovery","desc":"For Safe Mode, startup repair and System Restore.","icon":"shield","ask":"Restart into the recovery menu now? Save your work first. If the drive is encrypted, make sure the recovery key is saved."}], repair:async()=>({ok:true,msg:'Finished. Restart the PC.'}), users:async()=>['Owner'], target:async()=>({dir:'E:\\',free:2e11}), measure:async()=>({size:1e9,files:200}), backup:async()=>({dest:'E:\\x',bad:[],files:200,size:1e9}), bitlocker:async()=>[],
 tools:async()=>tools.map((t,i)=>({...t,files:i%3?[]:(t.exe||['setup.exe']).filter(x=>!x.includes('*')).concat(t.exe?[]:[]).slice(0,4)})), mine:async()=>[], apps:async()=>apps, install:async(ids)=>ids.map(id=>({id,ok:true})), folder:async()=>1, debloatCopy:async()=>'2026.12.09', debloatUpdate:async()=>({ok:true,msg:'Already the newest version'}) };
hk.update.onAvailable=()=>()=>{}; hk.info=async()=>({version:"1.2.0",admin:true,user:""});
})();
