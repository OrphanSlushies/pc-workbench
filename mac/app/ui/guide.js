/* Mac Workbench — guided walkthrough and tool how-tos */
(() => {
  const { $, $$, esc, icon, plural, toast, busy, show, state } = window.WB;
  const hk = window.hk, B = hk.bench, G = window.WBGuide;
  const KEY = 'wb-guides', KEEP = 30 * 864e5;
  let pc = '', all = {}, run = null, health = null, job = null, started = false, moveOn = '';
  try { all = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { all = {}; }
  for (const [k, v] of Object.entries(all)) if (!v || !G.PLAN[v.mode] || !Array.isArray(v.steps) || !v.steps.every((x) => G.S[x]) || Date.now() - v.at > KEEP) delete all[k];
  // each Mac keeps its own place, so one drive can be used on several Macs at once
  const save = () => { if (!pc) return; if (run) { run.at = Date.now(); all[pc] = run; } else delete all[pc]; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* not kept */ } };
  const base = () => ({ h: health, job, su: { checked: !!state.su.checked, n: state.su.list.filter((u) => !u.upgrade).length }, au: { checked: !!state.au.loaded, n: state.au.list.length }, apps: state.apps.loaded ? state.apps.list.filter((a) => !a.apple).map((a) => a.name) : null, intel: state.apps.loaded && state.arm ? state.apps.list.filter((a) => a.arch === 'Intel').map((a) => a.name) : [], now: Date.now() });
  const ctx = () => { const c = base(); if (run && run.mode === 'erase') c.left = run.steps.filter((x) => x !== 'erase' && !['ok', 'done'].includes(G.settled(x, c, run.marks[x]).s)).map((x) => G.S[x].title); return c; };
  const DOT = { ok: ['good', 'Fine'], todo: ['warn', 'To do'], fix: ['bad', 'Fix'], ask: ['', 'Your call'], wait: ['', '…'], done: ['good', 'Done'], skip: ['', 'Skipped'] };
  const stat = (id, c) => G.settled(id, c, run.marks[id]);

  async function gather(force, needs, parts) {
    const want = (k) => !needs || needs.includes(k), jobs = [];
    if (want('health') && (force || !health)) jobs.push(health && parts ? window.WB.recheck(parts) : window.WB.checkHealth());
    jobs.push(B.job().then((j) => { job = j; }));
    if (want('su') && (force || !state.su.checked)) jobs.push(window.WB.checkSu());
    if (want('au') && (force || !state.au.loaded)) jobs.push(window.WB.checkAu());
    if (want('apps') && (force || !state.apps.loaded) && !state.apps.loading) jobs.push(window.WB.loadApps());
    jobs.forEach((j) => Promise.resolve(j).finally(paint));
    await Promise.allSettled(jobs); paint();
  }
  window.WB.onHealth = (h) => { health = h; paint(); };

  function begin(mode, problems) { run = { mode, problems, steps: G.plan(mode, problems), i: 0, marks: {} }; save(); paint(); }
  function paint() {
    const onPage = $('#v-guide').classList.contains('on');
    $('#gdBack').classList.toggle('hidden', !run || onPage || !started); document.body.classList.toggle('gd-back', !!run && !onPage && started);
    if (run) $('#gdBack').lastChild.textContent = `Back to guide · step ${run.i + 1} of ${run.steps.length}`;
    if (!onPage) return;
    if (!run) return paintStart();
    const c = ctx(), st = run.steps.map((id) => stat(id, c)), id = run.steps[run.i], S = G.S[id], cur = st[run.i];
    const need = st.filter((x) => x.s === 'todo' || x.s === 'fix').length, fine = st.filter((x) => ['ok', 'done'].includes(x.s)).length;
    $('#gdSub').textContent = `${{ fresh: 'New or erased Mac', existing: 'Already set up', erase: 'Before you erase' }[run.mode]} · ${need} to do · ${fine} fine`;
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
      if (S.act.warn && ctx().left.length && !confirm(`Not finished yet: ${ctx().left.join(', ')}.\n\nOpen the erase settings anyway?`)) return;
      if (S.act.open) return hk.open(S.act.open); show(S.act.go); paint(); if (S.act.find) find(S.act.find); };
  }
  async function saveApps(b) {
    busy(b, true);
    try { await window.WB.loadApps(); const r = await B.appList(state.apps.list.map((a) => [a.name, a.version].filter(Boolean).join('  '))); toast(`${plural(r.count, 'app')} listed in ${r.file}`); } catch (e) { toast(e.message); }
    busy(b, false);
  }
  // scroll to the thing the step talks about, and flash it
  function find(what, tries = 0) {
    const el = what[0] === '#' ? $(what) : $(`#rpList [data-id="${CSS.escape(what)}"]`) || ($(`#tlList [data-g="${CSS.escape(what)}"]`) || {}).parentElement;
    if (!el) { if (tries < 25) setTimeout(() => find(what, tries + 1), 200); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('wb-flash'); setTimeout(() => el.classList.remove('wb-flash'), 2600);
  }
  window.WB.findOn = find;
  const probs = new Set();
  function paintStart() {
    const d = G.detect(ctx());
    $('#gdSub').textContent = 'Step by step, based on what this Mac needs'; $('#gdOver').classList.add('hidden');
    $('#gdBox').innerHTML = `<div class="glass card wb-pad gd-start"><p class="gd-det">${d ? esc(d.text) : 'Looking at this Mac…'}</p>
      <div class="gd-pick"><button class="gd-card${d && d.mode === 'fresh' ? ' rec' : ''}" data-m="fresh">${icon('plus')}<b>New or erased Mac</b><span class="muted small">Updates, security, backup and apps, in the right order</span>${d && d.mode === 'fresh' ? '<span class="badge good">Suggested</span>' : ''}</button>
      <button class="gd-card${d && d.mode === 'existing' ? ' rec' : ''}" data-m="existing">${icon('pulse')}<b>Mac already in use</b><span class="muted small">Protect their files, find the problem, fix it, then tune it up</span>${d && d.mode === 'existing' ? '<span class="badge good">Suggested</span>' : ''}</button>
      <button class="gd-card" data-m="erase">${icon('shield')}<b>Before you erase</b><span class="muted small">Files, passwords, sign-ins and licenses, before the Mac is wiped</span></button></div>
      <h3>What's wrong with it? <span class="muted small">Optional, for a Mac in use</span></h3><div class="wb-links">${Object.entries(G.PROBLEMS).map(([k, v]) => `<button class="btn sm${probs.has(k) ? ' primary' : ''}" data-p="${k}">${esc(v.name)}</button>`).join('')}</div></div>`;
    $$('#gdBox [data-p]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.p; probs.has(k) ? probs.delete(k) : probs.add(k); b.classList.toggle('primary', probs.has(k)); }));
    $$('#gdBox [data-m]').forEach((b) => b.addEventListener('click', () => { const p = [...probs]; probs.clear(); begin(b.dataset.m, b.dataset.m === 'existing' ? p : []); }));
  }
  $('#gdOver').addEventListener('click', () => { if (confirm('Start over? Your place in this walkthrough is cleared.')) { run = null; save(); paint(); } });
  $('#gdBack').addEventListener('click', () => show('guide'));

  /* ── tool how-tos ── */
  window.WB.howTo = (name) => { $('#howTitle').textContent = name; $('#howBody').innerHTML = `<ol class="gd-how">${(G.HOW[name] || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`; window.WB.openPanel($('#howModal')); };
  window.WB.hasHow = (name) => !!G.HOW[name];

  const prev = window.WB.onShow;
  window.WB.onShow = (v) => { prev(v); if (v === 'guide') { started = true; paint(); gather(false); } else paint(); };
  B.pc().then((n) => { pc = n || 'Mac'; if (!run && all[pc]) run = all[pc]; if (run) started = true; paint(); }).catch(() => { pc = 'Mac'; });
  paint();
})();
