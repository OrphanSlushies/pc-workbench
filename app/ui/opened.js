/* PC Workbench — loaded last. Once the page works and has heard from the main process, it says so.
 * After an update, the updater waits for this and puts the earlier version back if it never comes. */
(() => {
  const works = () => window.WB && window.WB.job && document.querySelector('.view.on') && /\d/.test(document.querySelector('#aboutVer').textContent);
  const t = setInterval(() => { if (works()) { clearInterval(t); window.hk.update.opened().catch(() => {}); } }, 200);
})();
