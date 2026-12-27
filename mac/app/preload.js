// Mac Workbench — safe bridge between the window and the main process.
const { contextBridge, ipcRenderer } = require('electron');
const call = async (ch, ...args) => { const r = await ipcRenderer.invoke(ch, ...args); if (!r.ok) throw new Error(r.error); return r.data; };
const on = (ch) => (fn) => { const h = (_e, p) => fn(p); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); };
const c = (ch) => (...a) => call(ch, ...a);
const B = ['health', 'report', 'repairs', 'repair', 'user', 'target', 'measure', 'backup', 'backups', 'putLook', 'putBack', 'reveal', 'tools', 'toolOpen', 'toolsGet', 'mine', 'mineOpen', 'folder', 'apps', 'install', 'appsSave', 'hwGet', 'hwSet', 'battery', 'pc', 'job', 'jobNew', 'recheck', 'appList', 'macosList', 'macosGet', 'driveState', 'driveUpdate', 'driveStop', 'driveMine'];
contextBridge.exposeInMainWorld('hk', {
  info: c('sys:info'), open: c('open:external'), kit: c('kit:open'), micAsk: c('mic:ask'),
  su: { list: c('su:list'), install: c('su:install'), onProgress: on('su:progress') },
  au: { list: c('au:list'), upgrade: c('au:upgrade'), onProgress: on('au:progress') },
  apps: { list: c('apps:list'), sizes: c('apps:sizes'), icon: c('apps:icon'), plan: c('apps:plan'), uninstall: c('apps:uninstall'), onSize: on('apps:size'), onProgress: on('apps:progress') },
  junk: { scan: c('junk:scan'), clean: c('junk:clean'), onProgress: on('junk:progress') },
  trash: { query: c('trash:query'), empty: c('trash:empty') },
  startup: { list: c('startup:list'), set: c('startup:set') },
  cache: { scan: c('cache:scan'), save: c('cache:save'), del: c('cache:delete'), clear: c('cache:clear'), reveal: c('cache:reveal'), openDir: c('cache:openDir'), addDir: c('cache:addDir'), removeDir: c('cache:removeDir'), onProgress: on('cache:progress') },
  disk: { drives: c('disk:drives'), pick: c('disk:pick'), scan: c('disk:scan'), cancel: c('disk:cancel'), view: c('disk:view'), kinds: c('disk:kinds'), state: c('disk:state'), reveal: c('disk:reveal'), trash: c('disk:trash'), onProgress: on('disk:progress') },
  bench: { ...Object.fromEntries(B.map((k) => [k, c('bench:' + k)])), onProgress: on('bench:progress'), onCopy: on('bench:copy'), onInstall: on('bench:install'), onDrive: on('bench:drive'), onMacos: on('bench:macos') },
  update: { check: c('update:check'), auto: c('update:auto'), beta: c('update:beta'), install: c('update:install'), onAvailable: on('update:available'), previous: c('update:previous'), goBack: c('update:goBack'), opened: c('update:opened'), onBack: on('update:back'), onProgress: on('update:progress') },
});
