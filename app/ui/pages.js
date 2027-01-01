/* PC Workbench — the sidebar's pages and their tabs, and what the search box can find. No page code here, so it can be tested on its own. */
(function (root) {
  // view: the section it shows (v-<view>). badge: its count. part: already counted by another tab, so it isn't added twice.
  const PAGES = [
    { id: 'home', name: 'Home', icon: 'home', tabs: [{ view: 'overview', name: 'Overview', icon: 'home' }, { view: 'activity', name: 'Activity', icon: 'clock' }] },
    { id: 'guide', name: 'Guide', icon: 'guide', tabs: [{ view: 'guide', name: 'Guide' }] },
    { id: 'check', name: 'Check', icon: 'pulse', tabs: [{ view: 'health', name: 'Health', icon: 'pulse', badge: 'Hl' }, { view: 'hw', name: 'Hardware tests', icon: 'keys' }] },
    { id: 'fix', name: 'Fix', icon: 'wrench', tabs: [{ view: 'repair', name: 'Repairs', icon: 'wrench' }, { view: 'tools', name: 'Tools', icon: 'folder' }, { view: 'usb', name: 'Windows USB', icon: 'win' }] },
    { id: 'backup', name: 'Backup', icon: 'save', tabs: [{ view: 'backup', name: 'Files', icon: 'folder' }, { view: 'keys', name: 'Keys and encryption', icon: 'shield' }] },
    { id: 'updates', name: 'Updates', icon: 'up', tabs: [{ view: 'wu', name: 'Windows', icon: 'win', badge: 'Wu' }, { view: 'wg', name: 'Apps', icon: 'apps', badge: 'Wg' }, { view: 'nv', name: 'Graphics drivers', icon: 'gpu', badge: 'Nv' }, { view: 'drv', name: 'Other drivers', icon: 'chip', badge: 'Drv', part: true }] },
    { id: 'apps', name: 'Apps', icon: 'apps', tabs: [{ view: 'setup', name: 'New PC setup', icon: 'plus' }, { view: 'apps', name: 'Installed', icon: 'apps' }, { view: 'startup', name: 'Startup', icon: 'power' }] },
    { id: 'storage', name: 'Storage', icon: 'pie', tabs: [{ view: 'clean', name: 'Clean up', icon: 'broom' }, { view: 'disk', name: 'Disk space', icon: 'pie' }, { view: 'cache', name: 'Cache viewer', icon: 'image' }] },
  ];
  const pageOf = (view) => PAGES.find((p) => p.tabs.some((t) => t.view === view));
  const where = (view) => { const p = pageOf(view); return p.tabs.length > 1 ? `${p.name} › ${p.tabs.find((t) => t.view === view).name}` : p.name; };

  // t: title. v: view. f: what to point out there. c: what to press there. go: 'settings', 'name' or a walkthrough. k: other words people use.
  const ENTRIES = [
    { t: 'Home', v: 'overview', k: 'overview start status check everything' },
    { t: 'Activity', v: 'activity', k: 'log logs history done what did changes record past list' },
    { t: 'Guided setup and repair', v: 'guide', k: 'guide walkthrough wizard help steps' },
    { t: 'Set up a new PC', go: 'fresh', v: 'guide', k: 'fresh install guide walkthrough windows' },
    { t: 'Before you erase', go: 'erase', v: 'guide', k: 'wipe reset factory format sell give away reinstall checklist guide' },
    { t: 'Health check', v: 'health', k: 'diagnose scan problems memory ram crashes blue screen antivirus defender virus drive ssd smart' },
    { t: 'Save a report', v: 'health', f: '#hlSave', k: 'health print results owner before after' },
    { t: 'Hardware tests', v: 'hw', k: 'test parts' },
    { t: 'Keyboard test', v: 'hw', c: '#hwTabs [data-id="keyboard"]', k: 'keys stuck typing hardware' },
    { t: 'Mouse and trackpad test', v: 'hw', c: '#hwTabs [data-id="mouse"]', k: 'touchpad click scroll hardware' },
    { t: 'Screen test', v: 'hw', c: '#hwTabs [data-id="screen"]', k: 'dead pixels monitor display touch touchscreen hardware' },
    { t: 'Speaker test', v: 'hw', c: '#hwTabs [data-id="sound"]', k: 'sound audio buzzing left right hardware' },
    { t: 'Microphone test', v: 'hw', c: '#hwTabs [data-id="mic"]', k: 'mic record hardware' },
    { t: 'Battery health', v: 'hw', c: '#hwTabs [data-id="battery"]', k: 'charge power laptop worn hardware', up: 2 },
    { t: 'Repairs', v: 'repair', k: 'fix' },
    { t: 'Tools', v: 'tools', k: 'programs utilities download' },
    { t: 'Your own apps', v: 'tools', f: '#tlMine', k: 'my apps folder portable programs' },
    { t: 'Windows 11 ISO', v: 'usb', f: '#isoCard', k: 'download image install media installer reinstall microsoft' },
    { t: 'Windows USB stick', v: 'usb', k: 'bootable boot flash thumb drive install media creation rufus ventoy' },
    { t: 'Set up Windows without a Microsoft account', v: 'usb', f: '#lcCard', k: 'local account bypass offline oobe shortcut' },
    { t: 'MemTest86+ and Rescuezilla', v: 'usb', f: '#rsCard', k: 'memory ram test rescue clone disk image boot stick' },
    { t: 'Back up files', v: 'backup', k: 'backup copy documents pictures photos desktop onedrive external drive save' },
    { t: 'Put files back', v: 'backup', f: '#pbCard', k: 'restore backup return copy after wipe reset new pc documents pictures' },
    { t: 'BitLocker recovery key', v: 'keys', f: '#blCard', k: 'locked unlock 48-digit encrypted' },
    { t: 'Windows activation key', v: 'keys', f: '#wkCard', k: 'product license licence serial activate activated' },
    { t: 'Drive encryption', v: 'keys', f: '#enCard', k: 'bitlocker encrypt decrypt decrypting turn off device' },
    { t: 'Windows Update', v: 'wu', k: 'updates patches security restart optional preview' },
    { t: 'App updates', v: 'wg', k: 'upgrade winget programs software update' },
    { t: 'Graphics drivers', v: 'nv', k: 'gpu video card nvidia geforce amd radeon intel arc display update' },
    { t: 'Clean graphics driver install', v: 'nv', f: '#ddCard', k: 'ddu flicker flickers screen display driver uninstaller safe mode' },
    { t: 'Other drivers', v: 'drv', k: 'device intel chipset wifi wi-fi bluetooth audio network missing update' },
    { t: 'Save or put back drivers', v: 'drv', f: '#dkCard', k: 'backup restore offline wifi wi-fi reinstall' },
    { t: 'New PC setup', v: 'setup', k: 'install usual apps programs software' },
    { t: 'Remove Windows clutter', v: 'setup', f: 'clutter', k: 'debloat bloatware bloat win11debloat ads trial' },
    { t: 'Installed apps', v: 'apps', k: 'uninstall remove delete programs software control panel' },
    { t: 'Startup apps', v: 'startup', k: 'autostart boot start open with windows' },
    { t: 'Clean up junk files', v: 'clean', k: 'temp temporary cache delete free space cleanup' },
    { t: 'Recycle Bin', v: 'clean', f: '#rbSize', k: 'empty trash deleted' },
    { t: 'Disk space', v: 'disk', k: 'storage full big large files folders drive usage' },
    { t: 'Cache viewer', v: 'cache', k: 'images videos gifs browser discord pictures deleted' },
    { t: 'Settings', go: 'settings', k: 'options preferences' },
    { t: 'Dark, light or glass style', go: 'settings', f: '#uiSel', k: 'theme mode look appearance color clean' },
    { t: 'Update PC Workbench', go: 'settings', f: '#updCheck', k: 'version app self update offline zip' },
    { t: 'Go back to the last version', go: 'settings', f: '#updCheck', k: 'undo update previous older downgrade rollback' },
    { t: 'Get beta versions', go: 'settings', f: '#updBeta', k: 'test early preview prerelease new version update' },
    { t: 'This is my PC', go: 'settings', f: '#drMine', k: 'keep saved tools installers current automatic' },
    { t: 'Name this PC', go: 'name', k: 'rename owner whose folder reports label' },
  ];
  // extra words for each repair, by its id
  const REPAIR_WORDS = {
    restore: 'system restore undo rollback', files: 'sfc dism corrupt damaged system', update: 'windows update stuck fails error', network: 'internet wifi wi-fi dns connection no', printer: 'printer printing print queue spooler paper stuck',
    audio: 'sound audio speakers no volume headphones', time: 'date time timezone wrong', store: 'microsoft store apps download', chkdsk: 'chkdsk disk errors file system', battery: 'battery laptop charge capacity', memtest: 'ram memory test crashes', bios: 'uefi firmware boot order', recovery: 'safe mode startup repair advanced options',
  };
  const PROBLEM_WORDS = { slow: 'slow speed lag laggy', crash: 'freeze blue screen bsod restart', net: 'wifi wi-fi network offline', virus: 'malware adware hijacked browser', upd: 'windows update stuck error', print: 'printing', sound: 'audio speakers', parts: 'hardware broken', lost: 'deleted recover recovery photos' };
  const repairs = (L) => L.map((r) => ({ t: r.name, v: 'repair', f: r.id, k: REPAIR_WORDS[r.id] || '', d: r.desc, up: 1 }));
  const problems = (P) => Object.entries(P).map(([id, p]) => ({ t: `Fix: ${p.name}`, go: 'existing', problem: id, v: 'guide', k: PROBLEM_WORDS[id] || '', d: 'Step by step', up: -5 }));
  const STICK = ['Rufus', 'Ventoy']; // these live on the Windows USB tab
  const tools = (L) => L.map((t) => ({ t: t.name, v: STICK.includes(t.name) ? 'usb' : 'tools', f: t.name, k: t.group, d: t.use, up: -3 }));
  const apps = (L) => L.map((a) => ({ t: `Install ${a.name}`, v: 'setup', f: `#suList input[value="${a.id}"]`, k: a.group, d: a.desc, up: -2 }));

  const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}+]+/u).filter(Boolean);
  const best = (list, w, full, start) => (list.includes(w) ? full : list.some((x) => x.startsWith(w)) ? start : 0);
  function score(e, q) {
    const title = words(e.t), key = words(e.k), desc = words(e.d); let sum = 0;
    for (const w of q) {
      const s = Math.max(best(title, w, 10, 8), best(key, w, 6, 4), w.length > 2 ? best(desc, w, 2, 1) : 0, w.length > 2 && title.some((x) => x.includes(w)) ? 3 : 0);
      if (!s) { const all = [...title, ...key].join(''), one = q.join(''); return one.length > 3 && all.includes(one) ? 3 + (e.up || 0) : 0; } // "bit locker" still finds BitLocker
      sum += s;
    }
    return sum / q.length + (title.join(' ').startsWith(q.join(' ')) ? 2 : 0) + (e.up || 0);
  }
  function search(list, text, max = 8) {
    const q = words(text); if (!q.length) return [];
    return list.map((e, i) => ({ e, i, s: score(e, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, max).map((x) => x.e);
  }
  const api = { PAGES, ENTRIES, STICK, pageOf, where, search, repairs, problems, tools, apps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WBPages = api;
})(typeof window !== 'undefined' ? window : globalThis);
