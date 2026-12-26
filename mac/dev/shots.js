// Saves a picture of every page and any page errors, then quits. Used with MW_SHOT, MW_OUT and optional MW_JS.
const fs = require('fs'), path = require('path');
module.exports = ({ app, win }) => {
  const out = process.env.MW_OUT, wc = win.webContents, log = [], wait = (ms) => new Promise((r) => setTimeout(r, ms)), js = (s) => wc.executeJavaScript(s).catch((e) => log.push('js: ' + e.message));
  fs.mkdirSync(out, { recursive: true });
  wc.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') log.push(`${e.level}: ${e.message} ${e.sourceId}:${e.lineNumber}`); }); wc.on('render-process-gone', () => log.push('page crashed'));
  const snap = async (n) => { fs.writeFileSync(path.join(out, n + '.png'), (await wc.capturePage()).toPNG()); };
  const text = async (n) => fs.writeFileSync(path.join(out, n + '.txt'), String(await js('document.querySelector(".view.on").innerText')));
  const until = async (test, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await js(test)) return true; await wait(500); } log.push('timed out: ' + test); return false; };
  wc.once('did-finish-load', async () => {
    try {
      const T0 = Date.now(); await until("document.querySelector('#checkAll').disabled", 8000); await until("!document.querySelector('#checkAll').disabled", 400000); log.push(`info: check everything took ${Math.round((Date.now() - T0) / 1000)} s`); await snap('01-overview'); await text('01-overview');
      let k = 2; for (const v of ['guide', 'health', 'hw', 'repair', 'backup', 'tools', 'su', 'au', 'setup', 'apps', 'startup', 'clean', 'cache']) { await js(`WB.show('${v}')`); await wait(v === 'startup' ? 6000 : 1500); const n = `${String(k++).padStart(2, '0')}-${v}`; await snap(n); await text(n); }
      await js("WB.show('guide');document.querySelector('[data-m=existing]').click()"); await wait(800); await snap('20-guide-step');
      for (const t of ['keyboard', 'mouse', 'screen', 'sound', 'mic', 'battery']) { await js(`WB.show('hw');document.querySelector('[data-id=${t}]').click();document.querySelector('#hwStage').scrollIntoView()`); await wait(700); await snap('21-' + t); }
      await js("WB.show('apps');document.querySelector('#appsList tbody tr').click();document.querySelector('#appsUninstall').click()"); await wait(2500); await snap('30-remove'); await js("document.querySelector('.modal.open [data-close]').click();document.querySelector('#settingsBtn').click()"); await wait(500); await snap('31-settings');
      await js("document.querySelector('#settings [data-close]').click();HK_theme.set({ui:'clean',mode:'light'});WB.show('health')"); await wait(700); await snap('32-clean');
      if (process.env.MW_JS) fs.writeFileSync(path.join(out, 'js.txt'), JSON.stringify(await js(process.env.MW_JS)));
    } catch (e) { log.push('driver: ' + e.stack); }
    fs.writeFileSync(path.join(out, 'log.txt'), log.join('\n') + '\n'); app.exit(0);
  });
};
