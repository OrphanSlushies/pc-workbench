// Mac Workbench — what starts with the Mac: background items and the older login items.
const fsp = require('./diskfs').promises, os = require('os'), path = require('path');
const { run, osa, plistFile, must, denied, shStr, asStr } = require('./sh');
const { parseDisabled } = require('./lib');

const HOME = os.homedir(), uid = process.getuid ? process.getuid() : 0;
const PLACES = [{ dir: path.join(HOME, 'Library/LaunchAgents'), where: 'Background item (you)', kind: 'agent' }, { dir: '/Library/LaunchAgents', where: 'Background item (everyone)', kind: 'agent' }, { dir: '/Library/LaunchDaemons', where: 'Runs with full access', kind: 'daemon' }];
const appOf = (p) => { const m = String(p || '').match(/\/([^/]+)\.app\//); return m ? m[1] : ''; };

async function list(withLogin) {
  const [mine, sys] = await Promise.all([run('/bin/launchctl', ['print-disabled', `gui/${uid}`]), run('/bin/launchctl', ['print-disabled', 'system'])]);
  const off = { agent: parseDisabled(mine.out), daemon: parseDisabled(sys.out) }, out = [];
  for (const p of PLACES) {
    let names; try { names = await fsp.readdir(p.dir); } catch { continue; }
    for (const n of names.filter((x) => x.endsWith('.plist') && !x.startsWith('com.apple.'))) {
      try { const f = path.join(p.dir, n), j = await plistFile(f), label = String(j.Label || n.slice(0, -6)), prog = String(j.Program || (j.ProgramArguments || [])[0] || ''); out.push({ kind: p.kind, label, name: appOf(prog) || label, command: [prog, ...(j.ProgramArguments || []).slice(1)].join(' '), publisher: label, where: p.where, file: f, enabled: label in off[p.kind] ? !off[p.kind][label] : !j.Disabled, always: !!(j.KeepAlive || j.RunAtLoad) }); } catch { /* damaged file */ }
    }
  }
  let login = 'skipped';
  if (withLogin) {
    const r = await osa(['with timeout of 20 seconds', 'set o to ""', 'tell application "System Events"', 'repeat with i in login items', 'set o to o & (name of i) & tab & (path of i) & linefeed', 'end repeat', 'end tell', 'return o', 'end timeout'], { timeout: 90000 });
    login = r.code === 0 ? 'ok' : denied(r.err) ? 'denied' : 'failed';
    if (r.code === 0) for (const l of r.out.split('\n').filter((x) => x.includes('\t'))) { const [name, p] = l.split('\t'); out.push({ kind: 'login', label: name, name, command: p, publisher: p, where: 'Login item', file: p, enabled: true, always: true }); }
  }
  return { items: out, login };
}
async function set(it, on, known) {
  const x = known.find((k) => k.kind === it.kind && k.label === it.label && k.file === it.file); if (!x) throw new Error('That item is gone. Refresh the list.');
  if (x.kind === 'login') {
    const r = await osa([on ? `tell application "System Events" to make login item at end with properties {path:${asStr(x.file)}, hidden:false}` : `tell application "System Events" to delete login item ${asStr(x.label)}`], { timeout: 30000 });
    if (r.code !== 0) throw new Error(denied(r.err) ? 'Allow Mac Workbench to control System Events under Privacy & Security > Automation.' : "macOS didn't allow it. Use Login Items in System Settings."); return true;
  }
  if (x.kind === 'daemon') { await must(on ? `/bin/launchctl enable system/${shStr(x.label)}; /bin/launchctl bootstrap system ${shStr(x.file)} 2>/dev/null; true` : `/bin/launchctl disable system/${shStr(x.label)} && { /bin/launchctl bootout system/${shStr(x.label)} 2>/dev/null; true; }`, `turn ${on ? 'on' : 'off'} ${x.name}`); return true; }
  const r = await run('/bin/launchctl', [on ? 'enable' : 'disable', `gui/${uid}/${x.label}`]); if (r.code !== 0) throw new Error("macOS didn't allow it. Use Login Items in System Settings.");
  await run('/bin/launchctl', on ? ['bootstrap', `gui/${uid}`, x.file] : ['bootout', `gui/${uid}/${x.label}`]); return true;
}
module.exports = { list, set };
