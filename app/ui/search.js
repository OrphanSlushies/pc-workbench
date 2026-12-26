/* PC Workbench — the search box in the title bar */
(() => {
  const { $, $$, esc, icon, openPanel, show } = window.WB;
  const B = window.hk.bench, P = window.WBPages, inp = $('#gsQ'), box = $('#gsList');
  let list = null, loading = null, hits = [], hot = 0;
  // repairs, tools and apps come from the app's own lists, so new ones are found without adding them here
  const load = () => loading || (loading = read());
  async function read() {
    list = [...P.ENTRIES, ...P.problems(window.WBGuide.PROBLEMS)];
    const [r, t, a] = await Promise.allSettled([B.repairs(), B.tools(), B.apps()]);
    list = [...P.ENTRIES, ...(r.value ? P.repairs(r.value) : []), ...P.problems(window.WBGuide.PROBLEMS), ...(t.value ? P.tools(t.value) : []), ...(a.value ? P.apps(a.value) : [])];
    if (r.reason || t.reason || a.reason) setTimeout(() => { loading = null; }, 5000);
    if (inp.value.trim() && document.activeElement === inp) paint();
  }
  const place = (e) => (e.go === 'settings' ? 'Settings' : e.go === 'name' ? 'Top of the window' : P.where(e.v));
  const glyph = (e) => (e.go === 'settings' ? 'gear' : e.go === 'name' ? 'folder' : (P.pageOf(e.v).tabs.find((t) => t.view === e.v).icon || P.pageOf(e.v).icon));
  const close = () => { box.classList.add('hidden'); inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); };
  function mark() { $$('.gs-it', box).forEach((el, i) => { el.classList.toggle('on', i === hot); el.setAttribute('aria-selected', i === hot); if (i === hot) { el.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', el.id); } }); }
  function paint() {
    if (!inp.value.trim()) return close();
    hits = P.search(list || P.ENTRIES, inp.value); hot = 0;
    box.innerHTML = hits.length ? hits.map((e, i) => `<div class="gs-it" role="option" id="gs-${i}" data-i="${i}">${icon(glyph(e))}<span class="grow"><b>${esc(e.t)}</b>${e.d ? `<span class="muted small">${esc(e.d)}</span>` : ''}</span><span class="muted small gs-w">${esc(place(e))}</span></div>`).join('') : '<div class="gs-none muted small">Nothing found. Try one word, such as printer, BitLocker or ISO.</div>';
    box.classList.remove('hidden'); inp.setAttribute('aria-expanded', 'true'); mark();
    $$('.gs-it', box).forEach((el) => { el.addEventListener('mousemove', () => { if (hot !== +el.dataset.i) { hot = +el.dataset.i; mark(); } }); el.addEventListener('click', () => go(hits[+el.dataset.i])); });
  }
  function press(sel, tries = 0) { const el = $(sel); if (el) el.click(); else if (tries < 25) setTimeout(() => press(sel, tries + 1), 200); }
  function go(e) {
    if (!e) return;
    inp.value = ''; close(); inp.blur();
    const open = $('.modal.open [data-close], .drawer.open [data-close]'); if (open) open.click();
    if (e.go === 'settings') { openPanel($('#settings')); if (e.f) window.WB.findOn(e.f); return; }
    if (e.go === 'name') return $('#nmChip').click();
    if (e.go) return window.WB.guide(e.go, e.problem ? [e.problem] : []);
    show(e.v); if (e.c) press(e.c); if (e.f) window.WB.findOn(e.f);
  }
  inp.addEventListener('focus', () => { load(); if (inp.value.trim()) paint(); });
  inp.addEventListener('input', () => { load(); paint(); });
  inp.addEventListener('blur', () => setTimeout(close, 120));
  box.addEventListener('mousedown', (e) => e.preventDefault()); // keeps the box focused, so the click lands
  inp.addEventListener('keydown', async (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) { hot = (hot + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; mark(); } }
    // on a slow drive, Enter can come before the lists are read
    else if (e.key === 'Enter') { e.preventDefault(); const q = inp.value; if (!q.trim()) return; const at = hot; await load(); if (inp.value !== q) return; paint(); go(hits[at] || hits[0]); }
    else if (e.key === 'Escape') { e.stopPropagation(); inp.value = ''; close(); inp.blur(); }
  });
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); inp.focus(); inp.select(); } });
})();
