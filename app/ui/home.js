/* PC Workbench — Home's quick check and suggested actions, with one button that does everything ticked */
(() => {
  const { $, $$, esc, icon, plural, loading, setTile, show, state, failed } = window.WB;
  const hk = window.hk, B = hk.bench, WB = window.WB, LIMIT = 25000;
  const ticks = new Map(), handled = new Set(); // what someone ticked or unticked, and what's been handled until the next check
  let early = [], startupOn = null, unread = [], quickDone = 0, run = null, plan = null, results = [], phase = 'idle', asked = null;

  const rows = () => window.WBSuggest.suggest({
    findings: WB.findings, wu: state.wu.checked && !failed.Wu ? state.wu.list : early, wg: state.wg.loaded ? state.wg.list : null,
    gpu: WB.gpu, intel: state.intel.r && state.intel.r.updates, rb: state.rb, restart: state.wu.reboot,
    junk: state.junk.list.filter((x) => state.junk.sel.has(x.id)).reduce((a, x) => a + x.size, 0),
    startupOn: state.st.loaded ? state.st.list.filter((a) => a.enabled).map((a) => a.name) : startupOn,
  }).filter((x) => !handled.has(x.id));
  const ticked = (x) => x.fix && (ticks.has(x.id) ? ticks.get(x.id) : x.tick);

  /* ── the list ── */
  const MARK = { wait: '<span class="badge">Waiting</span>', busy: '<span class="badge acc"><span class="dot busy"></span>Working</span>', ok: '<span class="badge good">Done</span>', bad: '<span class="badge bad">Didn\'t finish</span>' };
  function paint() {
    const L = plan || rows(), on = L.filter(ticked), box = $('#sgList');
    const line = (x) => {
      const st = plan && x.state;
      return `<div class="wb-row sg-row" data-id="${esc(x.id)}">${x.fix ? `<input type="checkbox" id="sg-${esc(x.id)}" ${ticked(x) ? 'checked' : ''} ${plan ? 'disabled' : ''}>` : `<span class="sg-m ${x.level === 'fix' ? 'bad' : 'warn'}" title="${x.level === 'fix' ? 'Fix' : 'Check'}">!</span>`}
        <label class="grow"${x.fix ? ` for="sg-${esc(x.id)}"` : ''}><b>${esc(x.title)}</b><span class="muted small sg-w">${esc((st && x.note) || x.why)}</span></label>${st ? MARK[st] : x.open ? `<button class="btn sm ghost" data-open>${esc(x.open)}</button>` : ''}</div>`;
    };
    const scanning = phase === 'scan' ? `<div class="sg-load">${loading(L.length ? 'Looking for more…' : 'Looking for updates, junk files and problems…')}</div>` : '';
    const none = phase === 'done' && !L.length && !results.length ? `<div class="empty">${icon('check')}<div class="big">Nothing to suggest</div><div>${missed().length ? "The parts that could be checked look fine." : 'The quick check found nothing that needs doing. Check everything looks deeper.'}</div></div>` : '';
    box.innerHTML = (plan ? '' : results.map((r) => `<div class="wb-row sg-res"><span class="badge ${r.ok ? 'good' : 'warn'}">${r.ok ? 'Done' : 'Check'}</span><span class="grow">${esc(r.text)}</span></div>`).join('')) + L.map(line).join('') + scanning + none;
    const fix = $('#sgFix'); fix.disabled = !!plan || phase === 'scan' || !on.length; fix.classList.toggle('busy', !!plan);
    fix.textContent = plan ? 'Fixing…' : on.length ? `Fix now (${on.length})` : 'Fix now'; $('#sgAgain').disabled = !!plan || phase === 'scan';
    $$('.sg-row', box).forEach((el) => {
      const x = L.find((y) => y.id === el.dataset.id), c = $('input', el), b = $('[data-open]', el);
      if (c) c.addEventListener('change', () => { ticks.set(x.id, c.checked); paint(); const again = document.getElementById(c.id); if (again) again.focus(); });
      if (b) b.addEventListener('click', () => (x.url ? hk.open(x.url) : show(x.go)));
    });
    $('#sgSub').textContent = status();
  }
  const missed = () => [...new Set([...unread.map((x) => x.toLowerCase()), ...Object.entries({ Wu: 'Windows Update', Wg: 'app updates', Nv: 'graphics drivers', Int: 'Intel drivers', Temp: 'junk files', Rb: 'the Recycle Bin' }).filter(([k]) => failed[k]).map(([, v]) => v)])];
  function status() {
    if (plan) return 'Working through the ticked items. You can use other pages meanwhile.';
    if (phase === 'idle') return rows().length ? 'From the checks done so far' : 'Press Check again to look for updates, junk files and problems';
    if (phase === 'scan') return `Quick check: ${run.total - run.left.size} of ${run.total} done`;
    const late = run ? [...run.left] : [], no = missed();
    return [`Checked at ${new Date(quickDone).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, took ${plural(Math.max(1, Math.round(run.took / 1000)), 'second')}`,
      late.length ? `Still checking ${late.join(', ')}` : asked ? 'Still asking Windows Update for anything newer' : '', no.length ? `Couldn't check ${no.join(', ')}` : ''].filter(Boolean).join('. ') + '.';
  }
  let soon = 0; // several checks often end together
  WB.suggest = () => { if (!soon) soon = setTimeout(() => { soon = 0; paint(); }, 30); };

  /* ── the quick check: stops waiting after 25 seconds, and slower answers are added when they arrive ── */
  async function health() {
    const r = await B.quick(); startupOn = r.startupOn; unread = r.unread || [];
    if (r.view) return WB.paintHealth(r.view);
    if ($('#hlSave').disabled === false) return null; // a full check finished first
    WB.findings = r.findings; const f = r.findings, bad = f.filter((x) => x.level === 'fix').length;
    return setTile('Hl', f.length ? plural(f.length, 'item') : 'Looks good', `From the quick check${bad ? `, ${bad} to fix now` : ''}`, bad ? 'bad' : f.length ? 'warn' : 'good');
  }
  async function quick() {
    if (phase === 'scan' || plan) return;
    const t0 = Date.now(); results = []; handled.clear(); unread = []; state.clean.scanned = true;
    const jobs = {
      'drives and security': health,
      'Windows updates': async () => { try { early = (await hk.wu.early()).updates || []; } finally { asked = WB.checkWu().finally(() => { asked = null; WB.suggest(); }); } },
      'app updates': () => WB.checkWg(), 'graphics drivers': () => WB.checkGpu(), 'Intel drivers': () => WB.checkIntel(), 'junk files': () => WB.scanTemp(), 'the Recycle Bin': () => WB.scanRb(),
    };
    const me = { left: new Set(Object.keys(jobs)), total: Object.keys(jobs).length, took: 0 }; run = me; phase = 'scan'; paint();
    const all = Promise.all(Object.entries(jobs).map(async ([k, f]) => { try { await f(); } catch { if (k === 'drives and security') unread.push(k); } me.left.delete(k); WB.suggest(); }));
    await Promise.race([all, new Promise((r) => setTimeout(r, LIMIT))]);
    me.took = Date.now() - t0; quickDone = Date.now(); phase = 'done'; paint();
    $('#ovSub').textContent = 'Suggestions are below. Check everything looks deeper.';
  }

  /* ── Fix now: one at a time, clean up first so the updates have room ── */
  const gotten = (x, what) => { handled.add(x.id); return { ok: true, text: `${what}'s installer is open. Follow its steps to finish.` }; };
  async function download(x, label, view, get, who) {
    WB.job('sgget', { label, view }); const off = hk.nv.onProgress(({ got, total }) => WB.job('sgget', { pct: total ? (got / total) * 100 : null }));
    try { await get(); return gotten(x, who); } finally { off(); WB.jobEnd('sgget'); }
  }
  async function windows(x) {
    if (WB.jobRunning('wu')) throw new Error('Windows updates are already being installed.');
    WB.job('wu', { label: x.title.replace('Install', 'Installing'), view: x.go }); const off = hk.wu.onProgress((l) => { x.note = l; WB.suggest(); });
    try {
      const r = await WB.wuApply(x.ids), what = x.id === 'wu' ? 'Windows update' : 'driver';
      const gone = (u) => r.okIds.includes(u.id) && !state.wu.done.has(u.id); // the ones that wait for a restart stay listed, marked so
      state.wu.list = state.wu.list.filter((u) => !gone(u)); early = early.filter((u) => !r.okIds.includes(u.id)); for (const u of state.wu.list) if (state.wu.done.has(u.id)) u.restart = true;
      return { ok: !r.bad, text: `${plural(r.ok, what)} installed${r.bad ? `, ${r.bad} didn't install. Updates > ${x.id === 'wu' ? 'Windows' : 'Other drivers'} says why` : ''}${r.reboot && r.ok ? '. Restart to finish' : ''}.` };
    } finally { off(); WB.jobEnd('wu'); }
  }
  async function apps(x) {
    const r = await WB.runWg(x.ids.filter((id) => state.wg.list.some((a) => a.id === id))); if (!r) throw new Error('App updates are already running.');
    return { ok: !r.bad, text: `${plural(r.ok, 'app')} updated${r.bad ? `, ${r.bad} not updated. Updates > Apps says why` : ''}.` };
  }
  const DO = { junk: async () => (await WB.cleanJunk()) || { ok: false, text: 'Clean up is already running.' }, rb: () => WB.emptyRb(), wu: windows, drv: windows, optdrv: windows, wg: apps };
  const doIt = (x) => (DO[x.id] ? DO[x.id](x) : x.card ? download(x, `Downloading the ${x.card.vendor} driver`, 'nv', () => (x.card.vendor === 'NVIDIA' ? hk.nv.download(x.card.url, x.card.latest) : B.intelGet(x.card.url, x.card.latest)), x.card.vendor)
    : download(x, "Downloading Intel's driver", 'drv', () => B.intelDrvGet(x.intel), 'Intel'));
  async function fixAll() {
    if (plan || phase === 'scan') return;
    const todo = rows().filter(ticked); if (!todo.length) return;
    plan = todo; results = []; for (const x of todo) x.state = 'wait'; paint(); const out = []; let tried = false;
    for (const x of todo) {
      x.state = 'busy'; paint(); let r;
      try { r = await doIt(x); } catch (e) { r = { ok: false, text: `${x.title}: ${e.message}` }; }
      if (x.id === 'junk' && r.ok) handled.add('junk'); // what's left is in use, so it isn't offered again until the next check
      x.state = r.ok ? 'ok' : 'bad'; x.note = r.text; out.push(r); tried ||= DO[x.id] === windows; paint();
    }
    plan = null; results = out; paint(); const bad = out.filter((r) => !r.ok).length;
    WB.toast(bad ? `${bad} of ${plural(out.length, 'fix')} need a look`.replace('fixs', 'fixes') : 'All ticked fixes are done');
    if (todo.some((x) => x.id === 'junk' || x.id === 'rb')) health().then(WB.suggest, () => {}); // the free space has changed
    if (tried) { asked = WB.checkWu().finally(() => { asked = null; WB.suggest(); }); paint(); }
  }
  $('#sgFix').addEventListener('click', fixAll);
  $('#sgAgain').addEventListener('click', quick);
  WB.quick = quick;
})();
