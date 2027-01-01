// PC Workbench — the list of what was done on each PC. One file per PC in the Data folder, kept until someone deletes it.
const fs = require('fs');
const path = require('path');
const fsp = fs.promises;
const { actionText } = require('./job');
const { TESTS } = require('./hwtest');

const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const names = (L) => (L.length > 8 ? `${L.slice(0, 8).join(', ')} and ${L.length - 8} more` : L.join(', '));
const firstLine = (s) => String(s || '').split(/\r?\n/)[0].trim().slice(0, 300);
const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';

// what: where it belongs in the list, which picks its icon. fail: how to say it when it didn't work.
const KINDS = {
  'wu:install': ['updates', () => 'install Windows updates'], 'wg:upgrade': ['updates', () => 'update apps'],
  'nv:download': ['drivers', () => 'get the NVIDIA driver'], 'bench:intelGet': ['drivers', () => 'get the Intel graphics driver'], 'bench:intelDrvGet': ['drivers', () => "get Intel's driver"], 'drv:intel': ['drivers', () => 'install Intel Driver & Support Assistant'],
  'bench:drvSave': ['drivers', () => "save this PC's drivers"], 'bench:drvFix': ['drivers', () => 'install saved drivers'], 'bench:drvBack': ['drivers', () => 'put saved drivers back'], 'bench:wifiRun': ['drivers', () => "open Intel's Wi-Fi driver installer"],
  'apps:uninstall': ['apps', () => 'remove an app'], 'bench:install': ['apps', () => 'install apps'], 'startup:set': ['startup', (a) => `change ${(a[0] && a[0].name) || 'an app'} at startup`], 'bench:debloat': ['apps', () => 'open Win11Debloat'],
  'junk:clean': ['clean', () => 'clean up junk files'], 'temp:clear': ['clean', () => 'clean up junk files'], 'cache:clear': ['clean', () => 'clear an app cache'], 'cache:delete': ['clean', () => 'delete cached files'], 'disk:trash': ['clean', (a) => `delete ${base(a[0])}`], 'rb:empty': ['clean', () => 'empty the Recycle Bin'],
  'bench:repair': ['repair', (a, title) => `run "${title}"`],
  'bench:toolInstall': ['tools', (a) => `install ${a[0]}`], 'bench:toolOpen': ['tools', (a) => `open ${a[0]}`], 'bench:mineOpen': ['tools', (a) => `open ${base(a[0])}`],
  'bench:backup': ['backup', (a) => `back up ${a[0]}'s files`], 'bench:putBack': ['backup', (a) => `put ${a[1]}'s files back`],
  'bench:encOff': ['keys', (a) => `turn off encryption on ${a[0]}`], 'bench:encAllow': ['keys', () => 'let Windows encrypt this PC again'],
  'bench:health': ['check'], 'bench:report': ['check'], 'bench:hwSet': ['check'], 'bench:winKeySave': ['keys'],
};

// What didn't work inside something that otherwise finished, such as one update of five
function missedText(ch, r) {
  const L = arr(r && r.results ? r.results : r).filter((x) => x && x.ok === false && x.message !== 'Skipped');
  if (!L.length) return '';
  const say = { 'wu:install': ["Didn't install", (x) => x.title], 'wg:upgrade': ["Didn't update", (x) => x.name || x.id], 'apps:uninstall': ["Didn't remove", (x) => x.name], 'bench:install': ["Didn't install", (x) => x.name] }[ch];
  return say ? `${say[0]} ${names(L.map(say[1]).filter(Boolean))}` : '';
}

// One entry for the list, or null when there's nothing worth keeping. title: the repair's name.
function entry(ch, args, r, error, title) {
  const k = KINDS[ch]; if (!k) return null;
  const made = (text, ok = true) => ({ kind: k[0], text, ...(ok ? {} : { ok: false }) });
  if (error) { const e = firstLine(error); return k[1] && !/^Wait for "/.test(e) ? made(`Couldn't ${k[1](args, title)}${e ? `. ${e}` : ''}`, false) : null; }
  switch (ch) {
    case 'bench:health': { const n = arr(r && r.findings).length; return { ...made(`Checked the PC's health: ${n ? `${n} thing${n === 1 ? '' : 's'} to look at` : 'no problems found'}`), daily: 'health' }; }
    case 'bench:hwSet': { const t = r && r[args[0]]; return t ? made(`${TESTS[args[0]]} test: ${t.ok ? 'passed' : 'problem found'}${t.note ? `. ${t.note}` : ''}`, t.ok) : null; }
    case 'bench:report': return made('Saved a health report');
    case 'bench:winKeySave': return made('Saved the Windows key to the PC Workbench drive');
    case 'bench:toolOpen': return made(`Opened ${args[0]}`);
    case 'bench:mineOpen': return made(`Opened ${base(args[0])}`);
    case 'bench:repair': return r && r.ok === false ? made(`Ran "${title}", but it didn't fully work. ${firstLine(r.msg)}`.trim(), false) : made(`Ran "${title}"`);
    default: {
      const did = actionText(ch, args, r), not = missedText(ch, r), cut = arr(r && r.bad).length > 0;
      if (!did && !not) return r && r.ok === false ? made(`Couldn't ${k[1](args, title)}`, false) : null;
      return made([did, not].filter(Boolean).join('. '), !not && !cut);
    }
  }
}

const parse = (text) => String(text).split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((x) => x && typeof x === 'object'); // a line cut short by an unplugged drive is skipped
const dayOf = (t) => new Date(t).toDateString();
// Newest first. Something done many times a day, such as the health check on opening, shows once a day.
function tidy(list) {
  const seen = new Set();
  return list.filter((x) => x.text && x.at).sort((a, b) => b.at - a.at).filter((x) => { if (!x.daily) return true; const k = `${x.daily}|${dayOf(x.at)}`; return !seen.has(k) && seen.add(k); });
}

// dir: where the files go. id(): { hw, host }, where hw survives a Windows reinstall and is '' when the PC has none. named(): PCs with a name.
// earlier(): what was done before this list existed.
function store({ dir, id, named, earlier, now = Date.now }) {
  const safe = (s) => String(s || '').replace(/[^\w\- ]/g, '').trim() || 'PC';
  const file = (k) => path.join(dir, `${k}.jsonl`);
  let line = Promise.resolve();
  const inTurn = (fn) => { const p = line.then(fn); line = p.catch(() => {}); return p; };
  const read = async (k) => { try { return parse(await fsp.readFile(file(k), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  const append = (k, rows) => fsp.appendFile(file(k), '\n' + rows.map((x) => JSON.stringify(x)).join('\n') + '\n');
  // Windows sometimes can't give the PC's built-in ID. A PC that has a name is still known by its Windows name then.
  async function mine() {
    const m = await id(); if (m.hw) return { key: m.hw, host: m.host };
    const n = (await named()).find((x) => x.host === m.host && x.hw);
    return { key: n ? n.hw : `pc-${safe(m.host)}`, host: m.host };
  }
  async function start() {
    const m = await mine();
    if (!fs.existsSync(file(m.key))) {
      await fsp.mkdir(dir, { recursive: true });
      await append(m.key, [{ host: m.host }, ...arr(await earlier()).filter((x) => x && x.text && x.at).map((x) => ({ at: x.at, kind: 'earlier', text: x.text }))]);
    }
    return m;
  }
  const add = (e) => inTurn(async () => { const m = await start(); await append(m.key, [{ at: now(), ...e }]); });
  const list = (key) => inTurn(async () => {
    let m = null; try { m = await start(); } catch { m = await mine(); } // a drive that can't be written to still shows what it has
    const all = await fsp.readdir(dir).catch(() => []), N = await named(), pcs = [];
    for (const f of all.filter((x) => x.endsWith('.jsonl'))) {
      const k = f.slice(0, -6), rows = (await read(k)) || [], host = (rows.find((x) => x.host) || {}).host || '', L = tidy(rows);
      const n = N.find((x) => x.hw && x.hw === k) || N.find((x) => !x.hw && `pc-${safe(x.host)}` === k);
      if (k === m.key || L.length) pcs.push({ key: k, name: (n && n.name) || host || k, here: k === m.key, last: L.length ? L[0].at : 0, rows: L });
    }
    pcs.sort((a, b) => b.here - a.here || b.last - a.last);
    const pick = pcs.find((p) => p.key === key) || pcs[0];
    return { pcs: pcs.map(({ rows, ...p }) => ({ ...p, count: rows.length })), key: pick ? pick.key : '', rows: pick ? pick.rows.map(({ daily, ...x }) => x) : [] };
  });
  return { add, list };
}
module.exports = { KINDS, entry, tidy, parse, store };
