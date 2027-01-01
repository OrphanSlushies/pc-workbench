/* PC Workbench — turns what the checks found into Home's suggested actions. No page code here, so it can be tested on its own. */
(function (root) {
  const GB = 1073741824;
  const size = (b) => (b >= GB ? `${(b / GB).toFixed(1)} GB` : `${Math.round(b / 1048576)} MB`);
  const n = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
  const names = (L, max = 3) => (L.length > max ? `${L.slice(0, max).join(', ')} and ${L.length - max} more` : L.join(', '));
  const OPEN = { backup: 'Open Backup', clean: 'Open Clean up', tools: 'Open Tools', repair: 'Open Repairs', drv: 'See drivers', wu: 'See updates', wg: 'See apps', nv: 'See drivers', keys: 'Open Keys', hw: 'Open tests', startup: 'Choose apps', disk: 'See what uses it' };
  const MANY = 10; // startup apps turned on before it's worth a suggestion

  /* s: what's known so far. Parts that weren't checked are missing, and nothing is said about those.
   * Each row: id, title, why, go (page to open), open (its button), level. With fix, "Fix now" can do it, and tick says if it starts ticked. */
  function suggest(s) {
    const first = [], fixes = [], rest = [], F = (s.findings || []).filter((x) => x.act);
    const failing = F.some((x) => x.act === 'Back up this PC now'); // nothing is ticked until the files are safe
    const row = (to, o) => to.push({ level: 'check', why: '', go: '', ...o, open: o.open || OPEN[o.go] || '' });
    const fix = (o) => row(fixes, { fix: true, ...o, tick: o.tick !== false && !failing });

    const wait = (s.wu || []).filter((u) => !u.restart), main = wait.filter((u) => !u.optional), list = (L) => names(L.map((u) => u.title));
    const win = main.filter((u) => !u.driver), drv = main.filter((u) => u.driver), opt = wait.filter((u) => u.optional && u.driver), ids = (L) => L.map((u) => u.id);
    const junk = s.junk || 0, low = F.some((x) => x.go === 'clean');
    if (junk >= GB || (low && junk >= GB / 10)) fix({ id: 'junk', title: `Clean up ${size(junk)} of temporary files and caches`, why: 'Passwords, history and sign-ins are kept.', go: 'clean' });
    if (s.rb && s.rb.items && (s.rb.size >= GB || (low && s.rb.size >= GB / 10))) fix({ id: 'rb', title: `Empty the Recycle Bin (${size(s.rb.size)})`, why: `${n(s.rb.items, 'deleted item')}. They can't be brought back after this.`, go: 'clean', tick: false });
    if (win.length) fix({ id: 'wu', ids: ids(win), title: `Install ${n(win.length, 'Windows update')}`, why: list(win), go: 'wu' });
    if (drv.length) fix({ id: 'drv', ids: ids(drv), title: `Install ${n(drv.length, 'driver update')}`, why: list(drv), go: 'drv' });
    if (opt.length) fix({ id: 'optdrv', ids: ids(opt), title: `Install ${n(opt.length, 'optional driver')}`, why: `${list(opt)}. Windows doesn't install these by itself.`, go: 'drv', tick: false });
    const apps = (s.wg || []).filter((a) => !a.explicit), notes = [...new Set(apps.map((a) => a.note).filter(Boolean))];
    if (apps.length) fix({ id: 'wg', ids: apps.map((a) => a.id), title: `Update ${n(apps.length, 'app')}`, why: [names(apps.map((a) => a.name)), ...notes].join('. '), go: 'wg' });
    // these open the maker's installer, which someone has to click through, so they're only done when asked for
    for (const c of ((s.gpu && s.gpu.cards) || []).filter((x) => x.newer)) {
      const o = { id: `gpu-${c.vendor}`, title: `Update the ${c.vendor} graphics driver to ${c.latest}`, go: 'nv' };
      if (c.url && c.vendor !== 'AMD') fix({ ...o, card: c, tick: false, why: `Opens ${c.vendor}'s installer, which you finish yourself.${s.gpu.laptop && c.vendor !== 'NVIDIA' ? " On a laptop, try the PC maker's driver first." : ''}` });
      else row(rest, { ...o, why: `Comes from ${c.vendor}'s own page.` });
    }
    for (const u of s.intel || []) {
      const o = { id: `intel-${u.id}`, title: `Update the Intel ${u.kind} driver to ${u.version}`, go: 'drv' };
      if (u.url) fix({ ...o, intel: u.id, tick: false, why: "Opens Intel's installer, which you finish yourself." }); else row(rest, o);
    }

    // problems from the health check, one row for each thing to do
    const acts = new Map(); for (const x of F) acts.set(x.act, [...(acts.get(x.act) || []), x]);
    for (const [act, L] of acts) {
      const bad = L.some((x) => x.level === 'fix'), why = L.slice(0, 3).map((x) => x.text).join(' ') + (L.length > 3 ? ` And ${L.length - 3} more.` : '');
      const full = L[0].go === 'clean' && fixes.some((x) => x.id === 'junk' || x.id === 'rb'); // cleaning up is already listed, so this opens the disk map
      const safe = /virus/i.test(act);
      row(bad ? first : rest, { id: `h-${act}`, title: act, why, level: bad ? 'fix' : 'check', go: full ? 'disk' : L[0].go, ...(safe ? { url: 'windowsdefender:', open: 'Open Windows Security' } : {}) });
    }
    if (s.restart && !acts.has('Restart this PC')) row(rest, { id: 'h-Restart this PC', title: 'Restart this PC', why: 'Updates are installed and waiting for a restart.' });
    if ((s.startupOn || []).length >= MANY) row(rest, { id: 'startup', title: 'Turn off startup apps you don\'t need', why: `${s.startupOn.length} apps start with Windows, which can slow it down: ${names(s.startupOn, 4)}.`, go: 'startup' });
    return [...first, ...fixes, ...rest];
  }
  const api = { suggest, OPEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WBSuggest = api;
})(typeof window !== 'undefined' ? window : globalThis);
