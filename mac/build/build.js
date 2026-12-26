// Builds one Mac Workbench.app for Apple silicon and Intel, and packs it as a disk image. Needs a Mac: node build.js
import { packager } from '@electron/packager';
import { flipFuses, FuseVersion, FuseV1Options as F } from '@electron/fuses';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname, appDir = path.join(here, '../app'), out = path.join(here, 'out'), NAME = 'Mac Workbench';
const { version } = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8')), { devDependencies } = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));
const run = (f, a) => execFileSync(f, a, { stdio: 'inherit' });
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);

// the Dock icon in every size, with the margin Mac icons have
const set = path.join(out, 'icon.iconset'), pad = path.join(out, 'pad.png'); fs.mkdirSync(set);
run('/usr/bin/sips', ['-z', '412', '412', path.join(here, 'icon.png'), '--out', pad]); run('/usr/bin/sips', ['-p', '512', '512', pad]);
for (const s of [16, 32, 128, 256, 512]) { run('/usr/bin/sips', ['-z', s, s, pad, '--out', path.join(set, `icon_${s}x${s}.png`)].map(String)); if (s < 512) run('/usr/bin/sips', ['-z', s * 2, s * 2, pad, '--out', path.join(set, `icon_${s}x${s}@2x.png`)].map(String)); }
run('/usr/bin/iconutil', ['-c', 'icns', set, '-o', path.join(out, 'icon.icns')]);

const why = (x) => `Mac Workbench ${x}`;
const [dir] = await packager({
  dir: appDir, out, name: NAME, platform: 'darwin', arch: 'universal', electronVersion: devDependencies.electron, icon: path.join(out, 'icon.icns'), asar: true, overwrite: true, prune: false,
  appVersion: version, buildVersion: version, appBundleId: 'com.orphanslushies.mac-workbench', appCategoryType: 'public.app-category.utilities',
  extendInfo: { NSMicrophoneUsageDescription: why('records five seconds to test the microphone. The recording is thrown away.'), NSAppleEventsUsageDescription: why('asks Finder to empty the Trash or remove apps, and reads your login items.'),
    ...Object.fromEntries(['DesktopFolder', 'DocumentsFolder', 'DownloadsFolder', 'RemovableVolumes', 'NetworkVolumes'].map((k) => [`NS${k}UsageDescription`, why('copies your files when you make a backup.')])) },
});
const app = path.join(dir, `${NAME}.app`);
await flipFuses(app, { version: FuseVersion.V1, [F.RunAsNode]: false, [F.EnableNodeOptionsEnvironmentVariable]: false, [F.EnableNodeCliInspectArguments]: false, [F.OnlyLoadAppFromAsar]: true, [F.EnableEmbeddedAsarIntegrityValidation]: true });
run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', app]); run('/usr/bin/codesign', ['--verify', '--deep', '--strict', app]);

const stage = path.join(out, 'stage'), dmg = path.join(out, `Mac-Workbench-v${version}.dmg`); fs.mkdirSync(stage);
run('/usr/bin/ditto', [app, path.join(stage, `${NAME}.app`)]); fs.symlinkSync('/Applications', path.join(stage, 'Applications')); fs.copyFileSync(path.join(here, 'Read me first.txt'), path.join(stage, 'Read me first.txt'));
for (let i = 1; ; i++) { try { run('/usr/bin/hdiutil', ['create', '-volname', NAME, '-srcfolder', stage, '-fs', 'HFS+', '-format', 'UDZO', '-ov', dmg]); break; } catch (e) { if (i === 4) throw e; } }
fs.writeFileSync(path.join(out, 'mac-update.json'), JSON.stringify({ version, sha256: createHash('sha256').update(fs.readFileSync(dmg)).digest('hex') }));
console.log(dmg, (fs.statSync(dmg).size / 1e6).toFixed(0) + ' MB');
