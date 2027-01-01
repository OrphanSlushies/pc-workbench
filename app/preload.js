// PC Workbench — safe bridge between the window and the main process.
const { contextBridge, ipcRenderer } = require('electron');

const call = async (ch, ...args) => {
  const r = await ipcRenderer.invoke(ch, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const on = (ch, fn) => {
  const h = (_e, p) => fn(p);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('hk', {
  info: () => call('sys:info'),
  brand: { get: () => call('brand:get'), onChange: (fn) => on('brand', fn) },
  restart: () => call('sys:restart'),
  wu: { list: () => call('wu:list'), early: () => call('wu:early'), install: (ids) => call('wu:install', ids), onProgress: (fn) => on('wu:progress', fn) },
  nv: { check: () => call('nv:check'), download: (url, v) => call('nv:download', url, v), onProgress: (fn) => on('nv:progress', fn) },
  wg: { list: () => call('wg:list'), upgrade: (ids) => call('wg:upgrade', ids), onProgress: (fn) => on('wg:progress', fn) },
  apps: {
    list: () => call('apps:list'), sizes: () => call('apps:sizes'), icon: (k) => call('apps:icon', k),
    plan: (keys) => call('apps:plan', keys), uninstall: (items, opts) => call('apps:uninstall', items, opts),
    wait: (what) => call('apps:wait', what), reveal: (p) => call('apps:reveal', p),
    onSize: (fn) => on('apps:size', fn), onProgress: (fn) => on('apps:progress', fn),
  },
  temp: { scan: (w) => call('temp:scan', w), clear: (w) => call('temp:clear', w), open: () => call('open:temp'), onProgress: (fn) => on('temp:progress', fn) },
  junk: { scan: () => call('junk:scan'), clean: (ids) => call('junk:clean', ids), onProgress: (fn) => on('junk:progress', fn) },
  startup: { list: () => call('startup:list'), icon: (id) => call('startup:icon', id), set: (it, on) => call('startup:set', it, on) },
  drv: { list: () => call('drv:list'), installIntel: () => call('drv:intel'), onProgress: (fn) => on('drv:progress', fn) },
  cache: {
    scan: () => call('cache:scan'), save: (ids, pick) => call('cache:save', ids, pick), del: (ids) => call('cache:delete', ids),
    clear: (src) => call('cache:clear', src), reveal: (id) => call('cache:reveal', id), openDir: (src) => call('cache:openDir', src),
    addDir: () => call('cache:addDir'), removeDir: (d) => call('cache:removeDir', d), onProgress: (fn) => on('cache:progress', fn),
  },
  disk: {
    drives: () => call('disk:drives'), scan: (p) => call('disk:scan', p), pick: () => call('disk:pick'), cancel: () => call('disk:cancel'),
    view: (p, d) => call('disk:view', p, d), types: () => call('disk:types'), reveal: (p) => call('disk:reveal', p), ask: (p) => call('disk:ask', p),
    trash: (p) => call('disk:trash', p), onProgress: (fn) => on('disk:progress', fn),
  },
  rb: { query: () => call('rb:query'), empty: () => call('rb:empty') },
  bench: {
    health: () => call('bench:health'), quick: () => call('bench:quick'), report: () => call('bench:report'), gpu: () => call('bench:gpu'), intelGet: (u, v) => call('bench:intelGet', u, v), intelDrv: () => call('bench:intelDrv'), intelDrvGet: (id) => call('bench:intelDrvGet', id),
    repairs: () => call('bench:repairs'), repair: (id) => call('bench:repair', id),
    users: () => call('bench:users'), target: () => call('bench:target'), look: (u) => call('bench:look', u), measure: (u, x) => call('bench:measure', u, x), backup: (u, x) => call('bench:backup', u, x), backups: (pick) => call('bench:backups', pick), putLook: (d, u) => call('bench:putLook', d, u), putBack: (d, u, n) => call('bench:putBack', d, u, n), reveal: (p) => call('bench:reveal', p), bitlocker: () => call('bench:bitlocker'),
    tools: () => call('bench:tools'), toolOpen: (n, f) => call('bench:toolOpen', n, f), toolInstall: (n) => call('bench:toolInstall', n), toolsGet: (n) => call('bench:toolsGet', n), mine: () => call('bench:mine'), mineOpen: (r) => call('bench:mineOpen', r), folder: (n) => call('bench:folder', n),
    apps: () => call('bench:apps'), install: (ids) => call('bench:install', ids), appsSave: (ids) => call('bench:appsSave', ids), debloat: () => call('bench:debloat'), debloatCopy: () => call('bench:debloatCopy'), debloatUpdate: () => call('bench:debloatUpdate'),
    hwGet: () => call('bench:hwGet'), hwSet: (id, ok, n) => call('bench:hwSet', id, ok, n), battery: () => call('bench:battery'),
    nameGet: () => call('bench:nameGet'), nameSet: (n, o) => call('bench:nameSet', n, o), reports: () => call('bench:reports'),
    localDrives: () => call('bench:localDrives'), localAdd: (d) => call('bench:localAdd', d),
    winKey: () => call('bench:winKey'), winKeySave: () => call('bench:winKeySave'),
    encState: () => call('bench:encState'), encOff: (d, p) => call('bench:encOff', d, p), encAllow: () => call('bench:encAllow'),
    pc: () => call('bench:pc'), job: () => call('bench:job'), jobNew: () => call('bench:jobNew'), activity: (pc) => call('bench:activity', pc), onActivity: (fn) => on('bench:activity', fn), recheck: (p) => call('bench:recheck', p), appList: (l) => call('bench:appList', l),
    drvState: () => call('bench:drvState'), drvSave: () => call('bench:drvSave'), drvFix: () => call('bench:drvFix'), drvBack: () => call('bench:drvBack'), wifiGet: () => call('bench:wifiGet'), wifiRun: () => call('bench:wifiRun'),
    isoCheck: (q) => call('bench:isoCheck', q), isoGet: () => call('bench:isoGet'), isoStop: () => call('bench:isoStop'), isoDelete: (n) => call('bench:isoDelete', n), onIso: (fn) => on('bench:iso', fn),
    driveState: () => call('bench:driveState'), driveUpdate: () => call('bench:driveUpdate'), driveStop: () => call('bench:driveStop'), driveMine: (on) => call('bench:driveMine', on), onDrive: (fn) => on('bench:drive', fn),
    onProgress: (fn) => on('bench:progress', fn), onCheck: (fn) => on('bench:checking', fn), onRepair: (fn) => on('bench:repairing', fn), onCopy: (fn) => on('bench:copy', fn), onInstall: (fn) => on('bench:install', fn), onDebloatCopy: (fn) => on('bench:debloatCopy', fn),
  },
  open: (url) => call('open:external', url),
  overlay: (o) => call('win:overlay', o),
  win: (what) => call('win:ctl', what), onMax: (fn) => on('win:max', fn),
  update: {
    check: () => call('update:check'), auto: (on) => call('update:auto', on), beta: (on) => call('update:beta', on),
    onOnline: (fn) => on('update:online', fn), install: (f) => call('update:install', f),
    folder: () => call('update:folder'), pick: () => call('update:pick'), openFolder: () => call('update:openFolder'),
    onAvailable: (fn) => on('update:available', fn),
    previous: () => call('update:previous'), goBack: () => call('update:goBack'), opened: () => call('update:opened'), onBack: (fn) => on('update:back', fn),
  },
});
