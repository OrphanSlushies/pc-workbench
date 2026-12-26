// Mac Workbench — repairs. Each one does a single thing. Steps that only a person can do are shown as instructions.
const { run, text, admin, must } = require('./sh');
const { cleanLine } = require('./lib');

const REPAIRS = [
  { id: 'firstaid', name: 'Check the drive (First Aid)', desc: 'Looks for file system errors. Doesn\'t change anything. The Mac may feel slow for a few minutes.', icon: 'temp' },
  { id: 'dns', name: 'Clear the DNS cache', desc: 'Fixes websites that won\'t open while others do.', icon: 'net' },
  { id: 'wifi', name: 'Restart Wi-Fi', desc: 'Turns Wi-Fi off and on and asks the router for a new address.', icon: 'net', ask: 'Turn Wi-Fi off and on? You\'ll be offline for a few seconds.' },
  { id: 'desktop', name: 'Restart the Dock, Finder and menu bar', desc: 'Fixes a stuck Dock, desktop or menu bar. Open documents aren\'t affected.', icon: 'refresh', ask: 'Restart the Dock, Finder and menu bar? Copies running in Finder will stop.' },
  { id: 'spotlight', name: 'Rebuild search', desc: 'Fixes Spotlight when it misses files. Search is incomplete until it finishes, which can take hours.', icon: 'refresh', ask: 'Erase the Spotlight index and build it again? Search will be incomplete for a while.' },
  { id: 'audio', name: 'Restart sound', desc: 'Restarts the macOS sound service.', icon: 'music' },
  { id: 'bluetooth', name: 'Restart Bluetooth', desc: 'For keyboards, mice and headphones that keep dropping.', icon: 'refresh', ask: 'Restart Bluetooth? A Bluetooth keyboard or mouse will disconnect for a few seconds.' },
  { id: 'printer', name: 'Clear stuck print jobs', desc: 'Cancels every waiting job and restarts printing.', icon: 'print', ask: 'Delete every waiting print job?' },
  { id: 'time', name: 'Fix the clock', desc: 'Syncs with Apple\'s time server. A wrong clock breaks websites and sign-ins.', icon: 'clock' },
  { id: 'rosetta', name: 'Install Rosetta', desc: 'Lets Apple silicon Macs run apps made for Intel. macOS 27 is the last version with full support.', icon: 'chip', arm: true, ask: 'Install Rosetta from Apple? This accepts Apple\'s license for it.' },
  { id: 'safe', name: 'Start in safe mode', desc: 'Checks the drive, clears system caches and leaves out extra startup items.', icon: 'shield', steps: true },
  { id: 'diag', name: 'Apple Diagnostics', desc: 'Apple\'s own hardware test: memory, fans, battery, sensors and more.', icon: 'pulse', steps: true },
  { id: 'recovery', name: 'Open macOS Recovery', desc: 'For repairing or erasing the drive, and reinstalling macOS without losing files.', icon: 'gear', steps: true },
  { id: 'nvram', name: 'Reset NVRAM and SMC', desc: 'For wrong volume, display or startup drive, and odd fan or charging behavior.', icon: 'power', steps: true },
];
const STEPS = {
  safe: { arm: ['Shut down the Mac.', 'Hold the power button until "Loading startup options" appears.', 'Pick the startup drive, hold Shift and choose Continue in Safe Mode.', 'Restart normally when you\'re done.'], intel: ['Restart and hold Shift right away.', 'Let go when the sign-in window appears. "Safe Boot" shows in the menu bar.', 'Restart normally when you\'re done.'] },
  diag: { arm: ['Unplug everything except power, keyboard, mouse and screen.', 'Shut down, then hold the power button until the startup options appear.', 'Hold Command and D until the Mac restarts, then follow the steps.', 'Write down any reference code, such as PPT004.'], intel: ['Unplug everything except power, keyboard, mouse and screen.', 'Shut down, turn it on and hold D right away. If that doesn\'t work, use Option and D.', 'Write down any reference code, such as PPT004.'] },
  recovery: { arm: ['Shut down, then hold the power button until the startup options appear.', 'Choose Options, then Continue.', 'Disk Utility > First Aid repairs the drive. Reinstall macOS keeps files, but back up first.'], intel: ['Restart and hold Command and R until the Apple logo appears.', 'Disk Utility > First Aid repairs the drive. Reinstall macOS keeps files, but back up first.'] },
  nvram: { arm: ['Apple silicon Macs check and reset these by themselves.', 'Shut down, wait 30 seconds and turn the Mac back on. That\'s all there is to do.'], intel: ['NVRAM: shut down, turn it on and hold Option, Command, P and R for 20 seconds.', 'SMC on Macs with a T2 chip: shut down, then hold the power button for 10 seconds. Wait a few seconds and turn it on.', 'SMC on older laptops: shut down, hold left Shift, Control, Option and the power button for 10 seconds, then turn it on.', 'SMC on desktops: unplug the power for 15 seconds, plug it in and wait 5 more.'] },
};
const done = (msg, x) => ({ ok: true, msg, ...x });
const wifiPort = async () => { const m = (await text('/usr/sbin/networksetup', ['-listallhardwareports'])).match(/Hardware Port: Wi-Fi\s*\nDevice: (\w+)/); return m ? m[1] : ''; };

const RUN = {
  firstaid: async (line) => { const r = await run('/usr/sbin/diskutil', ['verifyVolume', '/'], { timeout: 1800000, onLine: line }), L = (r.out + r.err).split('\n').map(cleanLine).filter(Boolean); return { ok: r.code === 0, msg: r.code === 0 ? 'No problems found.' : 'It found possible problems. Back up, then run First Aid from Recovery.', output: L.slice(-12).join('\n') }; },
  dns: async () => { await must('/usr/bin/dscacheutil -flushcache; /usr/bin/killall -HUP mDNSResponder', 'clear the DNS cache'); return done('DNS cache cleared. Try the website again.'); },
  wifi: async () => {
    const d = await wifiPort(); if (!d) throw new Error('This Mac has no Wi-Fi.');
    const s = (x) => run('/usr/sbin/networksetup', ['-setairportpower', d, x]);
    const a = await s('off'); await new Promise((r) => setTimeout(r, 2500)); const b = await s('on');
    if (a.code !== 0 || b.code !== 0 || /not a Wi-Fi/i.test(a.out + b.out)) throw new Error("macOS didn't allow it. Turn Wi-Fi off and on from the menu bar."); return done('Wi-Fi is back on. It can take a few seconds to connect.');
  },
  desktop: async () => { const r = await run('/usr/bin/killall', ['Dock', 'Finder', 'SystemUIServer', 'ControlCenter']); await run('/usr/bin/open', ['-g', '-a', 'Finder']); return r.code === 0 || !/No matching processes/.test(r.err) || r.err.split('\n').filter(Boolean).length < 4 ? done('Restarted.') : { ok: false, msg: 'Nothing was running to restart.' }; },
  spotlight: async () => { const o = await must('/usr/bin/mdutil -i on / ; /usr/bin/mdutil -E /', 'rebuild the search index'); if (/disabled|error/i.test(o) && !/enabled/i.test(o)) throw new Error('Spotlight is turned off for this drive.'); return done('Search is rebuilding. Leave the Mac on and plugged in.'); },
  audio: async () => { await must('/usr/bin/killall coreaudiod', 'restart sound'); return done('Sound restarted.'); },
  bluetooth: async () => { await must('/usr/bin/pkill bluetoothd', 'restart Bluetooth'); return done('Bluetooth restarted. Devices reconnect in a few seconds.'); },
  printer: async () => { const r = await run('/usr/bin/cancel', ['-a', '-x']); if (r.code !== 0) await must('/usr/bin/cancel -a -x', 'clear the print queue'); return done('Print queue cleared.'); },
  time: async () => { const r = await admin('/usr/sbin/systemsetup -setusingnetworktime on >/dev/null 2>&1; /usr/bin/sntp -sS time.apple.com', 'set the clock'); return r.code === 0 ? done('Clock synced. Check that the time zone is right too.') : { ok: false, msg: "Automatic time is on, but Apple's time server didn't answer. Some networks block it. Check the clock again in a few minutes." }; },
  rosetta: async (line) => { if ((await run('/usr/bin/arch', ['-x86_64', '/usr/bin/true'])).code === 0) return done('Rosetta is already installed.'); const r = await admin('/usr/sbin/softwareupdate --install-rosetta --agree-to-license', 'install Rosetta', { onLine: line }); return r.code === 0 ? done('Rosetta installed.') : { ok: false, msg: "Rosetta didn't install. Check the internet connection." }; },
};
async function repair(id, arm, line = () => {}) {
  if (STEPS[id]) return { ok: true, steps: STEPS[id][arm ? 'arm' : 'intel'] };
  if (!Object.hasOwn(RUN, id)) throw new Error('Unknown repair');
  return RUN[id](line);
}
module.exports = { REPAIRS, STEPS, RUN, repair, wifiPort };
