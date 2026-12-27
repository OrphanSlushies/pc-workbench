/* PC Workbench — guided walkthrough, tool how-tos and the Windows ISO card */
(() => {
  const { $, $$, esc, icon, plural, fmtBytes, toast, busy, show, state } = window.WB;
  const hk = window.hk, B = hk.bench, G = window.WBGuide;
  const KEY = 'wb-guides', KEEP = 30 * 864e5;
  let pc = '', all = {}, run = null, health = null, job = null, started = false, moveOn = '', fixing = false;
  const NAME = { fresh: 'Fresh install', existing: 'Already set up', erase: 'Before you erase' };
  try { all = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { all = {}; }
  for (const [k, v] of Object.entries(all)) if (!v || !G.PLAN[v.mode] || !Array.isArray(v.steps) || !v.steps.every((x) => G.S[x]) || Date.now() - v.at > KEEP) delete all[k];
  // each PC keeps its own place, so one drive can be used on several PCs at once
  const save = () => { if (!pc) return; if (run) { run.at = Date.now(); all[pc] = run; } else delete all[pc]; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* not kept */ } };
  const base = () => ({ h: health, drv: window.WB.drv || null, job, wu: { checked: !!state.wu.checked, n: state.wu.list.filter((u) => !u.optional && !u.restart).length, opt: state.wu.list.filter((u) => u.optional && !u.restart).length }, gpu: window.WB.gpu || null, apps: state.apps.loaded ? state.apps.list.map((a) => a.name) : null, now: Date.now() });
  const ctx = () => { const c = base(); if (run && run.mode === 'erase') c.left = run.steps.filter((x) => x !== 'erase' && !['ok', 'done'].includes(G.settled(x, c, run.marks[x]).s)).map((x) => G.S[x].title); return c; };
  const DOT = { ok: ['good', 'Fine'], todo: ['warn', 'To do'], fix: ['bad', 'Fix'], ask: ['', 'Your call'], wait: ['', '…'], done: ['good', 'Done'], skip: ['', 'Skipped'] };
  const stat = (id, c) => G.settled(id, c, run.marks[id]);

  async function gather(force, needs, parts) {
    const want = (k) => !needs || needs.includes(k), jobs = [];
    if (want('health') && (force || !health)) jobs.push(health && parts ? window.WB.recheck(parts) : window.WB.checkHealth());
    if (want('drv') && (force || !window.WB.drv)) jobs.push(window.WB.drvState());
    jobs.push(B.job().then((j) => { job = j; }));
    if (want('wu') && (force || !state.wu.checked)) jobs.push(window.WB.checkWu());
    if (want('gpu') && (force || !window.WB.gpu)) jobs.push(window.WB.checkGpu());
    if (want('apps') && (force || !state.apps.loaded) && !state.apps.loading) jobs.push(window.WB.loadApps());
    jobs.forEach((j) => Promise.resolve(j).finally(paint));
    await Promise.allSettled(jobs); paint();
  }
  window.WB.onHealth = (h) => { health = h; paint(); };

  function begin(mode, problems) { fixing = false; run = { mode, problems, steps: G.plan(mode, problems), i: 0, marks: {} }; save(); paint(); }
  function paint() {
    const onPage = $('#v-guide').classList.contains('on');
    $('#gdBack').classList.toggle('hidden', !run || onPage || !started); document.body.classList.toggle('gd-back', !!run && !onPage && started);
    if (run) $('#gdBack').lastChild.textContent = `Back to guide · step ${run.i + 1} of ${run.steps.length}`;
    if (!onPage) return;
    if (!run) return fixing ? paintFix() : paintStart();
    const c = ctx(), st = run.steps.map((id) => stat(id, c)), id = run.steps[run.i], S = G.S[id], cur = st[run.i];
    const need = st.filter((x) => x.s === 'todo' || x.s === 'fix').length, fine = st.filter((x) => ['ok', 'done'].includes(x.s)).length;
    $('#gdSub').textContent = `${window.WB.pcLabel ? window.WB.pcLabel + ' · ' : ''}${NAME[run.mode]} · ${need} to do · ${fine} fine`;
    $('#gdOver').classList.remove('hidden');
    $('#gdBox').innerHTML = `<div class="gd"><div class="glass card gd-list">${run.steps.map((x, k) => `<button class="gd-i${k === run.i ? ' on' : ''}" data-i="${k}"><span class="gd-n s-${st[k].s}">${['ok', 'done'].includes(st[k].s) ? '✓' : k + 1}</span><span>${esc(G.S[x].title)}</span></button>`).join('')}</div>
      <div class="glass card gd-step"><div class="muted small">Step ${run.i + 1} of ${run.steps.length}</div><h2>${esc(S.title)}</h2><p>${esc(S.why)}</p>
      <div class="gd-stat"><span class="badge ${DOT[cur.s][0]}">${DOT[cur.s][1]}</span><span class="grow">${esc(cur.text)}</span>${S.needs ? '<button class="btn sm ghost" id="gdCheck">Check again</button>' : ''}</div>
      ${moveOn === id ? `<div class="gd-still">It still needs doing. Finish it and choose Done again, or choose Move on to come back later.</div>` : ''}<h3>${cur.s === 'ok' ? 'Nothing needed. If you want to do it anyway:' : 'What to do'}</h3><ol>${S.how.map((h) => `<li>${esc(h)}</li>`).join('')}</ol>
      <div class="gd-acts">${S.act ? `<button class="btn ${cur.s === 'ok' ? '' : 'primary'}" id="gdAct">${esc(S.act.label)}</button>` : ''}<span class="grow"></span><button class="btn ghost" id="gdPrev" ${run.i ? '' : 'disabled'}>Back</button><button class="btn ghost" id="gdSkip">${moveOn === id ? 'Move on' : 'Skip'}</button><button class="btn ${cur.s === 'ok' || !S.act ? 'primary' : ''}" id="gdNext">${run.i === run.steps.length - 1 ? 'Finish' : cur.s === 'ok' ? 'Next' : 'Done, next'}</button></div></div></div>`;
    const move = (d) => { run.i = Math.max(0, Math.min(run.steps.length - 1, run.i + d)); save(); paint(); };
    $$('#gdBox .gd-i').forEach((b) => b.addEventListener('click', () => { run.i = +b.dataset.i; save(); paint(); }));
    $('#gdPrev').onclick = () => move(-1);
    $('#gdSkip').onclick = () => { run.marks[id] = 'skip'; moveOn = ''; next(); };
    $('#gdNext').onclick = async () => {
      if (cur.s === 'ok') return next();
      if (S.verify && ['todo', 'fix', 'wait', 'skip'].includes(cur.s)) {
        const b = $('#gdNext'), at = run; busy(b, true); b.textContent = 'Checking…'; delete run.marks[id];
        await gather(true, S.needs, S.parts); if (run !== at || run.steps[run.i] !== id) return;
        const now = G.S[id].status(ctx()).s; if (['todo', 'fix'].includes(now)) { moveOn = id; save(); return paint(); }
      }
      moveOn = ''; run.marks[id] = 'done'; next();
    };
    function next() { if (run.i === run.steps.length - 1) { const left = run.steps.filter((x) => run.marks[x] === 'skip' || (!run.marks[x] && ['todo', 'fix'].includes(G.S[x].status(ctx()).s)) || (G.S[x].verify && ['todo', 'fix'].includes(G.settled(x, ctx(), run.marks[x]).s))); if (left.length && !confirm(`Finish? Not done: ${left.map((x) => G.S[x].title).join(', ')}.`)) { save(); return paint(); } run = null; save(); toast('Walkthrough finished'); return paint(); } move(1); }
    const chk = $('#gdCheck'); if (chk) chk.onclick = async () => { busy(chk, true); chk.textContent = 'Checking…'; delete run.marks[id]; await gather(true, S.needs, S.parts); };
    const act = $('#gdAct'); if (act) act.onclick = () => { if (S.act.run === 'applist') return saveApps(act);
      if (S.act.warn && ctx().left.length && !confirm(`Not finished yet: ${ctx().left.join(', ')}.\n\nOpen Recovery settings anyway?`)) return;
      if (S.act.open) return hk.open(S.act.open); show(S.act.go); paint(); if (S.act.find) find(S.act.find); };
  }
  async function saveApps(b) {
    if (!(await window.WB.needName())) return;
    busy(b, true);
    try { await window.WB.loadApps(); const r = await B.appList(state.apps.list.map((a) => [a.name, a.version].filter(Boolean).join('  '))); toast(`${plural(r.count, 'app')} listed in ${r.file}`); } catch (e) { toast(e.message); }
    busy(b, false);
  }
  // scroll to the thing the step talks about, and flash it
  function find(what, tries = 0) {
    const at = /^[#.[]/.test(what) ? $(what) : null, el = at ? at.closest('.wb-pick, .row, .clean-card, .wb-form') || at : /^[#.[]/.test(what) ? null : what === 'drivers' ? $('#dkCard') : what === 'encrypt' ? $('#enCard') : what === 'winkey' ? $('#wkCard') : what === 'clutter' ? $('#suDebloat') && $('#suDebloat').closest('.wb-form') : $(`#rpList [data-id="${CSS.escape(what)}"]`) || ($(`#tlList [data-g="${CSS.escape(what)}"], #ubList [data-g="${CSS.escape(what)}"]`) || {}).parentElement;
    if (!el) { if (tries < 25) setTimeout(() => find(what, tries + 1), 200); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('wb-flash'); setTimeout(() => el.classList.remove('wb-flash'), 2600);
  }
  window.WB.findOn = find;
  const probs = new Set();
  function paintStart() {
    const d = G.detect(ctx());
    $('#gdSub').textContent = 'Step by step, based on what this PC needs'; $('#gdOver').classList.add('hidden');
    $('#gdBox').innerHTML = `<div class="glass card wb-pad gd-start"><p class="gd-det">${d ? esc(d.text) : 'Looking at this PC…'}</p>
      <div class="gd-pick"><button class="gd-card${d && d.mode === 'fresh' ? ' rec' : ''}" data-m="fresh">${icon('plus')}<b>Fresh Windows install</b><span class="muted small">Updates, drivers, activation, clutter and apps, in the right order</span>${d && d.mode === 'fresh' ? '<span class="badge good">Suggested</span>' : ''}</button>
      <button class="gd-card${d && d.mode === 'existing' ? ' rec' : ''}" data-m="existing">${icon('pulse')}<b>PC already in use</b><span class="muted small">Protect their files, find the problem, fix it, then tune it up</span>${d && d.mode === 'existing' ? '<span class="badge good">Suggested</span>' : ''}</button>
      <button class="gd-card" data-m="erase">${icon('shield')}<b>Before you erase</b><span class="muted small">Files, passwords, sign-ins, licenses and drivers, before Windows is wiped</span></button></div>
      <h3>What's wrong with it? <span class="muted small">Optional, for a PC in use</span></h3><div class="wb-links">${Object.entries(G.PROBLEMS).map(([k, v]) => `<button class="btn sm${probs.has(k) ? ' primary' : ''}" data-p="${k}">${esc(v.name)}</button>`).join('')}</div></div>`;
    $$('#gdBox [data-p]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.p; probs.has(k) ? probs.delete(k) : probs.add(k); b.classList.toggle('primary', probs.has(k)); }));
    $$('#gdBox [data-m]').forEach((b) => b.addEventListener('click', () => { const p = [...probs]; probs.clear(); begin(b.dataset.m, b.dataset.m === 'existing' ? p : []); }));
  }
  // "Fix a problem" on Home: only the problems, without the other walkthroughs
  function paintFix() {
    $('#gdSub').textContent = "Pick what's wrong, and those steps come first"; $('#gdOver').classList.add('hidden');
    $('#gdBox').innerHTML = `<div class="glass card wb-pad gd-start"><h2>What's wrong with this PC?</h2><p class="muted">Pick one or more. It starts with keeping their files safe.</p>
      <div class="gd-probs">${Object.entries(G.PROBLEMS).map(([k, v]) => `<button class="btn${probs.has(k) ? ' primary' : ''}" aria-pressed="${probs.has(k)}" data-p="${k}">${esc(v.name)}</button>`).join('')}</div>
      <div class="gd-acts"><button class="btn ghost" id="gdAll">All walkthroughs</button><span class="grow"></span><button class="btn primary" id="gdGo">${probs.size ? 'Start' : 'Not sure, check everything'}</button></div></div>`;
    $$('#gdBox [data-p]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.p; probs.has(k) ? probs.delete(k) : probs.add(k); paintFix(); $(`#gdBox [data-p="${k}"]`).focus(); }));
    $('#gdAll').onclick = () => { fixing = false; paint(); };
    $('#gdGo').onclick = () => { const p = [...probs]; probs.clear(); begin('existing', p); };
  }
  // Opens a walkthrough from Home or the search box. One that's already under way is picked up where it was left.
  window.WB.guide = (mode, problems = []) => {
    const other = !!run && (run.mode !== mode || problems.some((p) => !(run.problems || []).includes(p)));
    if (other && !confirm(`You're on step ${run.i + 1} of ${run.steps.length} in "${NAME[run.mode]}". Leave it and start "${mode === 'existing' ? 'Fix a problem' : NAME[mode]}"? Your place in it is cleared.`)) return;
    if (other) { run = null; save(); }
    show('guide');
    if (run) return;
    if (mode !== 'existing') return begin(mode, []);
    fixing = true; probs.clear(); problems.forEach((p) => probs.add(p)); paint();
  };
  $('#gdOver').addEventListener('click', () => { if (confirm('Start over? Your place in this walkthrough is cleared.')) { run = null; save(); paint(); } });
  $('#gdBack').addEventListener('click', () => show('guide'));

  /* ── tool how-tos ── */
  window.WB.howTo = (name) => { $('#howTitle').textContent = name; $('#howBody').innerHTML = `<ol class="gd-how">${(G.HOW[name] || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`; window.WB.openPanel($('#howModal')); };
  window.WB.hasHow = (name) => !!G.HOW[name];

  /* ── "local" shortcut ── */
  $('#lcHow').addEventListener('click', () => window.WB.howTo('Set up with a local account'));
  $('#lcAdd').addEventListener('click', async () => {
    const box = $('#lcBox'), b = $('#lcAdd'); busy(b, true);
    try {
      const L = await B.localDrives();
      box.innerHTML = (L.some((d) => d.windows) ? '' : '<div class="wb-row muted small">No Windows USB stick found. Make one in step 2 first, or plug it in and choose Add to a drive again.</div>') + L.map((d) => `<div class="wb-row"><div class="grow"><b>${esc(d.drive)}</b> ${esc(d.label)}<div class="muted small">${d.windows ? 'Windows USB stick. Type local during setup.' : `This Workbench drive. Plug it in during setup and type ${esc(d.drive)}\\local, but the letter may differ.`}</div></div>${d.done ? '<span class="badge good">Added</span>' : ''}<button class="btn sm${d.windows && !d.done ? ' primary' : ''}" data-l="${esc(d.drive)}">${d.done ? 'Add again' : 'Add'}</button></div>`).join('');
      $$('[data-l]', box).forEach((x) => x.addEventListener('click', async () => { busy(x, true); try { const d = await B.localAdd(x.dataset.l); toast(d.windows ? 'Added. Press Shift+F10 during setup and type local.' : `Added to ${d.drive}`); b.click(); } catch (e) { toast(e.message); busy(x, false); } }));
    } catch (e) { toast(e.message); }
    busy(b, false);
  });

  /* ── Windows ISO ── */
  let iso = null, isoGetting = false;
  const isoText = () => {
    if (!iso) return ['', 'Not checked yet'];
    return { current: ['good', `Up to date${iso.version ? ` (${iso.version})` : ''}: ${iso.file}`], old: ['warn', `A newer one is out${iso.version ? ` (${iso.version})` : ''}`], none: ['warn', `None saved${iso.version ? `. Latest is ${iso.version}.` : ''}`], unhashed: ['', `Press Check to compare your ISO with ${iso.version || 'the latest one'}`], unknown: ['', "Couldn't read Microsoft's page. Open it in your browser instead."] }[iso.state];
  };
  function paintIso() {
    const [cls, t] = isoText(); $('#isoState').className = 'small ' + (cls || 'muted'); $('#isoState').textContent = t;
    $('#isoGet').textContent = iso && iso.state === 'current' ? 'Download again' : 'Download'; $('#isoGet').classList.toggle('primary', !!iso && ['old', 'none'].includes(iso.state));
  }
  async function checkIso(quiet) { const b = $('#isoCheck'); busy(b, true); $('#isoState').textContent = 'Checking…'; try { iso = await B.isoCheck(!!quiet); } catch (e) { if (!quiet) toast(e.message); iso = null; } busy(b, false); if (!isoGetting) { window.WB.jobEnd('iso'); paintIso(); } offerOld(); }
  async function offerOld() { if (!iso || iso.state !== 'current' || !iso.old.length || iso.asked) return; iso.asked = true; const L = iso.old; if (confirm(`Delete the older Windows ISO ${L.map((x) => x.name).join(', ')} (${fmtBytes(L.reduce((a, x) => a + x.size, 0))})? This can't be undone.`)) { try { await B.isoDelete(L.map((x) => x.name)); toast('Older ISO deleted'); iso.old = []; } catch (e) { toast(e.message); } } }
  B.onIso((x) => {
    if (x.phase === 'hash' && !isoGetting) window.WB.job('iso', { label: 'Checking the Windows ISO', view: 'usb' });
    if (x.phase === 'get') window.WB.job('iso', { label: 'Downloading Windows 11', view: 'usb', pct: x.total ? (x.got / x.total) * 100 : null, stop: () => B.isoStop() });
    if (x.phase === 'verify') window.WB.job('iso', { label: 'Checking the Windows download', view: 'usb', pct: null, stop: null });
    if (x.phase === 'done') window.WB.jobEnd('iso', { ok: x.ok, text: x.ok ? 'Windows ISO saved and verified' : x.error });
    if (x.phase === 'hash') $('#isoState').textContent = `Checking ${x.name}. This can take a few minutes.`;
    if (x.phase === 'get') { isoGetting = true; $('#isoState').className = 'small'; $('#isoState').textContent = `Downloading ${x.name}: ${fmtBytes(x.got)}${x.total ? ` of ${fmtBytes(x.total)}` : ''}`; $('#isoStop').classList.remove('hidden'); }
    if (x.phase === 'verify') { $('#isoState').textContent = 'Checking the download against Microsoft\'s checksum…'; $('#isoStop').classList.add('hidden'); }
    if (x.phase === 'done') { isoGetting = false; $('#isoStop').classList.add('hidden'); toast(x.ok ? x.note || 'Windows ISO saved and verified' : x.error); checkIso(true); }
  });
  $('#isoCheck').addEventListener('click', () => checkIso());
  $('#isoStop').addEventListener('click', () => B.isoStop());
  $('#isoGet').addEventListener('click', async () => {
    if (!confirm("Microsoft's download page opens in a small window. In it:\n\n1. Under Disk Image (ISO), pick Windows 11 and choose Confirm.\n2. Pick English (United States) and choose Confirm.\n3. Choose 64-bit Download.\n\nThe app saves it to this drive and checks it. It's about 8 GB.")) return;
    try { await B.isoGet(); } catch (e) { toast(e.message); }
  });
  paintIso();

  const prev = window.WB.onShow;
  window.WB.onShow = (v) => { prev(v); fixing = false; if (v === 'guide') { started = true; paint(); gather(false); } else paint(); if (v === 'usb' && !iso && !isoGetting) checkIso(true); };
  B.pc().then((n) => { pc = n || 'PC'; if (!run && all[pc]) run = all[pc]; if (run) started = true; paint(); }).catch(() => { pc = 'PC'; });
  paint();
})();
