/* PC Workbench — "Whose PC is this?": pick a name used before, or type a new one */
(() => {
  const { $, $$, esc, plural, toast, busy, openPanel } = window.WB;
  const B = window.hk.bench, M = $('#nmModal'), inp = $('#nmInput'), list = $('#nmList'), go = $('#nmGo'), msg = $('#nmMsg');
  let cur = '', names = [], hot = -1, wait = null, skip = false, forSave = false;
  const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
  const key = (s) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const paintChip = () => { $('#nmChip span').textContent = cur || 'Name this PC'; $('#nmChip').classList.toggle('none', !cur); $('#nmChip').title = cur ? 'Reports for this PC go in this folder. Click to change it.' : 'Give this PC a name to keep its reports together'; };
  async function load() { try { const r = await B.nameGet(); cur = r.name; names = r.names; } catch { names = []; } window.WB.pcLabel = cur; paintChip(); window.WB.paintPc(); }
  function paintList(all) {
    const q = key(inp.value), L = all || !q ? names : names.filter((n) => key(n.name).includes(q)); hot = -1;
    list.innerHTML = L.length ? L.map((n) => `<button type="button" class="nm-it" role="option" data-n="${esc(n.name)}"><b>${esc(n.name)}</b><span class="muted small">${n.name === cur ? 'This PC now · ' : ''}${n.files ? plural(n.files, 'file') : 'No reports yet'}${n.last ? ` · ${day(n.last)}` : ''}</span></button>`).join('') : `<div class="muted small nm-none">${names.length ? 'No earlier name matches. A new folder will be made.' : 'No names used yet. Type the first one.'}</div>`;
    $$('.nm-it', list).forEach((b) => b.addEventListener('click', () => { inp.value = b.dataset.n; msg.innerHTML = ''; list.classList.add('hidden'); buttons(); go.focus(); }));
  }
  const openList = (all) => { paintList(all); list.classList.remove('hidden'); };
  const exact = () => names.find((n) => key(n.name) === key(inp.value));
  function buttons() {
    const v = inp.value.trim(), hit = exact(); go.disabled = !v; go.textContent = hit ? `Use "${hit.name}"` : 'Use this name';
    $('#nmRename').classList.toggle('hidden', !(cur && v && v !== cur && (!hit || hit.name === cur)));
  }
  const done = (ok) => { const w = wait; wait = null; if (M.classList.contains('open')) $('[data-close]', M).click(); if (w) w(ok); };
  async function submit(opt = {}, name = inp.value) {
    busy(go, true); msg.innerHTML = '';
    try {
      const r = await B.nameSet(name, opt);
      if (r.ask === 'similar') { msg.innerHTML = `<div class="gd-still">"${esc(r.name)}" is already used. Did you mean that one?<div class="gd-acts"><button class="btn sm primary" id="nmYes">Use "${esc(r.name)}"</button><button class="btn sm" id="nmNo">No, keep "${esc(r.typed)}"</button></div></div>`; $('#nmYes').onclick = () => submit({}, r.name); $('#nmNo').onclick = () => submit({ ...opt, sure: true }, r.typed); }
      else if (r.ask === 'other') { msg.innerHTML = `<div class="gd-still">"${esc(r.name)}" is already used for a different PC${r.model ? ` (${esc(r.model)})` : ''}. Put both PCs' reports in the same folder?<div class="gd-acts"><button class="btn sm" id="nmYes">Yes, share it</button><button class="btn sm primary" id="nmNo">Pick another name</button></div></div>`; $('#nmYes').onclick = () => submit({ sure: true }, r.name); $('#nmNo').onclick = () => { msg.innerHTML = ''; inp.focus(); inp.select(); }; }
      else { const was = cur; await load(); if (!forSave) toast(opt.rename ? `Renamed to ${r.name}` : r.moved ? `${r.name}: moved ${plural(r.moved, 'earlier report')} into its folder` : was === r.name ? `Still ${r.name}` : `This PC is now ${r.name}`); done(true); }
    } catch (e) { msg.innerHTML = `<div class="gd-still">${esc(e.message)}</div>`; }
    busy(go, false); if (M.classList.contains('open')) buttons();
  }
  async function ask(saving) {
    forSave = !!saving; await load(); inp.value = cur; msg.innerHTML = ''; list.classList.add('hidden'); buttons();
    $('#nmSkip').classList.toggle('hidden', !saving); openPanel(M); setTimeout(() => { inp.focus(); inp.select(); if (!cur) openList(true); }, 60);
  }
  // Called before saving a report. False means they closed the box, so nothing is saved.
  window.WB.needName = async () => { if (cur || skip) return true; await load(); if (cur) return true; return new Promise((res) => { wait = res; ask(true); }); };
  inp.addEventListener('input', () => { msg.innerHTML = ''; openList(); buttons(); }); $('#nmDrop').addEventListener('click', () => { if (list.classList.contains('hidden')) { openList(true); inp.focus(); } else list.classList.add('hidden'); });
  inp.addEventListener('keydown', (e) => {
    const L = $$('.nm-it', list), open = !list.classList.contains('hidden');
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); if (!open) return openList(true); if (!L.length) return; hot = (hot + (e.key === 'ArrowDown' ? 1 : hot < 0 ? 0 : -1) + L.length) % L.length; L.forEach((x, i) => x.classList.toggle('on', i === hot)); L[hot].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); if (open && hot >= 0) L[hot].click(); else if (!go.disabled) submit(); }
    else if (e.key === 'Escape' && open) { e.stopPropagation(); list.classList.add('hidden'); }
  });
  go.addEventListener('click', () => submit()); $('#nmRename').addEventListener('click', () => submit({ rename: true }));
  $('#nmSkip').addEventListener('click', () => { skip = true; done(true); }); $('#nmFolder').addEventListener('click', () => B.reports().catch((e) => toast(e.message))); $('#hlFolder').addEventListener('click', () => B.reports().catch((e) => toast(e.message)));
  $('#nmChip').addEventListener('click', () => ask(false));
  new MutationObserver(() => { if (!M.classList.contains('open') && wait) done(false); }).observe(M, { attributes: true, attributeFilter: ['class'] });
  load();
})();
