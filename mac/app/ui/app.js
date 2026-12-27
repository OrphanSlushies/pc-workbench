/* Mac Workbench — window logic */
(() => {
  const hk = window.hk;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id) => `<svg class="i"><use href="#i-${id}"/></svg>`;
  const fmtBytes = (b) => {
    if (b == null || isNaN(b)) return '—';
    if (b < 1024) return `${b} B`;
    const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
    do { b /= 1024; i++; } while (b >= 1024 && i < u.length - 1);
    return `${b >= 100 ? b.toFixed(0) : b >= 10 ? b.toFixed(1) : b.toFixed(2)} ${u[i]}`;
  };
  const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
  const fmtDate = (d) => {
    if (!d) return '';
    const m = String(d).match(/^(\d{4})(\d{2})(\d{2})$/);
    const m2 = String(d).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dt = m ? new Date(+m[1], +m[2] - 1, +m[3]) : m2 ? new Date(+m2[1], +m2[2] - 1, +m2[3]) : new Date(d);
    return isNaN(dt) ? '' : dt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  };
  let toastT;
  const toast = (msg, ms = 4000) => { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); };
  const busy = (btn, on) => { if (!btn) return; btn.disabled = on; btn.classList.toggle('busy', on); };
  const loading = (msg) => `<div class="loading"><div class="spinner"></div>${esc(msg)}</div>`;
  const errBox = (msg) => `<div class="empty"><div class="big bad">Something went wrong</div><div>${esc(msg)}</div></div>`;
  const setTile = (id, v, s, cls) => { const el = $('#t' + id); el.textContent = v; el.className = 'v ' + (cls || ''); $('#t' + id + 'S').textContent = s; };
  const setBadge = (id, n, warn) => { const el = $('#n' + id); el.textContent = n ? String(n) : ''; el.classList.toggle('warn', !!warn); };

  /* ── layout: each page = pinned top (title + search/filter bars) and a list that scrolls under it ── */
  $$('.view').forEach((v) => {
    const top = document.createElement('div'); top.className = 'vtop';
    const body = document.createElement('div'); body.className = 'vbody';
    [...v.children].forEach((el) => {
      if (el.classList.contains('head') && !top.children.length) top.appendChild(el);
      else if (el.classList.contains('toolbar') && top.children.length) top.appendChild(el);
      else body.appendChild(el);
    });
    if (top.children.length) v.appendChild(top);
    v.appendChild(body);
  });
  const scroller = () => $('.view.on .vbody') || $('#main');

  /* ── dropdowns: glass menus in place of the plain ones ── */
  let ddOpen = null;
  function ddClose() { if (!ddOpen) return; ddOpen.menu.remove(); ddOpen.btn.classList.remove('open'); ddOpen.btn.setAttribute('aria-expanded', 'false'); ddOpen = null; }
  function enhanceSelect(sel) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'dd'; btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<span class="dd-label"></span><svg class="dd-caret" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
    sel.classList.add('dd-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
    sel.after(btn);
    const sync = () => { const o = sel.options[sel.selectedIndex]; $('.dd-label', btn).textContent = o ? o.textContent : ''; btn.disabled = sel.disabled; };
    // keep the button's text right when code sets .value or rebuilds the options
    const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    Object.defineProperty(sel, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); sync(); } });
    new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, characterData: true });
    const pick = (v) => { if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); } ddClose(); btn.focus(); };
    const open = () => {
      if (ddOpen && ddOpen.btn === btn) return ddClose();
      ddClose();
      const menu = document.createElement('div');
      menu.className = 'dd-menu'; menu.setAttribute('role', 'listbox');
      menu.innerHTML = [...sel.options].map((o, i) => `<div class="dd-opt${o.selected ? ' on' : ''}" role="option" data-i="${i}" aria-selected="${o.selected}"><svg class="dd-check" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg><span>${esc(o.textContent)}</span></div>`).join('');
      document.body.appendChild(menu);
      const r = btn.getBoundingClientRect();
      menu.style.minWidth = r.width + 'px';
      const h = Math.min(menu.scrollHeight, 320);
      const below = window.innerHeight - r.bottom - 12;
      menu.style.left = Math.min(r.left, window.innerWidth - menu.offsetWidth - 10) + 'px';
      menu.style.top = (below >= h || below > r.top ? r.bottom + 6 : r.top - 6 - h) + 'px';
      menu.style.maxHeight = Math.max(120, Math.min(320, below >= h || below > r.top ? below : r.top - 12)) + 'px';
      let hi = sel.selectedIndex;
      const mark = () => $$('.dd-opt', menu).forEach((el, i) => { el.classList.toggle('hi', i === hi); if (i === hi) el.scrollIntoView({ block: 'nearest' }); });
      mark();
      menu.addEventListener('mousedown', (e) => e.preventDefault());
      menu.addEventListener('click', (e) => { const o = e.target.closest('.dd-opt'); if (o) pick(sel.options[+o.dataset.i].value); });
      menu.addEventListener('mousemove', (e) => { const o = e.target.closest('.dd-opt'); if (o && +o.dataset.i !== hi) { hi = +o.dataset.i; $$('.dd-opt', menu).forEach((el, i) => el.classList.toggle('hi', i === hi)); } });
      btn.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
      ddOpen = { btn, menu, key: (e) => {
        const n = sel.options.length;
        if (e.key === 'ArrowDown') { hi = Math.min(n - 1, hi + 1); mark(); }
        else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); mark(); }
        else if (e.key === 'Home') { hi = 0; mark(); }
        else if (e.key === 'End') { hi = n - 1; mark(); }
        else if (e.key === 'Enter' || e.key === ' ') { if (hi >= 0) pick(sel.options[hi].value); }
        else if (e.key === 'Escape' || e.key === 'Tab') { ddClose(); }
        else return;
        e.preventDefault();
      } };
    };
    btn.addEventListener('click', open);
    btn.addEventListener('keydown', (e) => {
      if (ddOpen && ddOpen.btn === btn) return ddOpen.key(e);
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(); }
    });
    sync();
  }
  $$('select').forEach(enhanceSelect);
  document.addEventListener('mousedown', (e) => { if (ddOpen && !ddOpen.menu.contains(e.target) && !ddOpen.btn.contains(e.target)) ddClose(); });
  window.addEventListener('resize', ddClose);
  document.addEventListener('scroll', (e) => { if (ddOpen && !ddOpen.menu.contains(e.target)) ddClose(); }, true);

  /* ── navigation ── */
  function show(view) {
    $$('.nav[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    $$('.view').forEach((v) => v.classList.toggle('on', v.id === 'v-' + view));
    scroller().scrollTop = 0;
    if ((view === 'apps' || view === 'au') && !state.apps.loaded && !state.apps.loading) loadApps();
    if (view === 'clean' && !state.clean.scanned) scanClean();
    if (view === 'startup' && !state.st.loaded) loadStartup();
    if (view === 'disk') window.WB.disk.show();
    if (view === 'cache' && !cv.loaded && !cv.scanning) {
      $('#cvGrid').innerHTML = `<div class="glass empty" style="grid-column:1/-1">${icon('image')}<div class="big">This shows private pictures</div><div>Cached images from apps and browsers, including deleted ones. On someone else's Mac, ask first.</div><button class="btn" id="cvOk" style="margin-top:14px">Scan caches</button></div>`;
      $('#cvOk').addEventListener('click', scanCache);
    }
    if (window.WB && window.WB.onShow) window.WB.onShow(view);
  }
  $$('.nav[data-view]').forEach((b) => { b.title = b.childNodes[1] ? b.childNodes[1].textContent.trim() : ''; b.addEventListener('click', () => show(b.dataset.view)); });
  $$('.tile[data-go]').forEach((t) => t.addEventListener('click', (e) => { if (!e.target.closest('button')) show(t.dataset.go); }));

  /* ── drawer / modal ── */
  const scrim = $('#scrim');
  const openPanel = (el) => { el.classList.add('open'); scrim.classList.add('on'); };
  const closePanels = () => { if (state.apps.running) return; $$('.drawer.open, .modal.open').forEach((e) => e.classList.remove('open')); scrim.classList.remove('on'); };
  scrim.addEventListener('click', closePanels);
  $$('[data-close]').forEach((b) => b.addEventListener('click', closePanels));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanels(); });
  $('#settingsBtn').addEventListener('click', () => openPanel($('#settings')));

  /* ── settings ── */
  function paintLook() {
    const t = window.HK_theme.get();
    $$('#uiSel button').forEach((b) => b.classList.toggle('on', b.dataset.ui === t.ui));
    $$('#modeSel button').forEach((b) => b.classList.toggle('on', b.dataset.m === t.mode));
    $('#modeRow').classList.toggle('hidden', t.ui !== 'clean');
  }
  $$('#uiSel button').forEach((b) => b.addEventListener('click', () => { window.HK_theme.set({ ui: b.dataset.ui }); paintLook(); }));
  $$('#modeSel button').forEach((b) => b.addEventListener('click', () => { window.HK_theme.set({ mode: b.dataset.m }); paintLook(); }));
  paintLook();
  const optAuto = $('#optAuto');
  optAuto.checked = localStorage.getItem('hk-auto') !== '0';
  optAuto.addEventListener('change', () => localStorage.setItem('hk-auto', optAuto.checked ? '1' : '0'));

  const state = {
    su: { list: [], sel: new Set() },
    au: { list: [], sel: new Set(), status: {} },
    apps: { list: [], sel: new Set(), sizes: {}, icons: {}, sort: { key: 'name', dir: 1 }, loaded: false, loading: false, running: false },
    clean: { scanned: false },
  };

  /* ── macOS updates ── */
  async function checkSu() {
    const btn = $('#suCheck'); busy(btn, true);
    $('#suBox').innerHTML = loading('Asking Apple for updates… this can take a minute.');
    setTile('Su', '…', 'Checking…');
    try {
      const L = (await hk.su.list()).updates;
      state.su.list = L; state.su.checked = true;
      state.su.sel = new Set(L.filter((u) => !u.restart).map((u) => u.id));
      renderSu();
      const now = L.filter((u) => !u.upgrade), up = L.find((u) => u.upgrade);
      setTile('Su', now.length ? plural(now.length, 'update') : 'Up to date', now.length ? now.map((u) => u.title).slice(0, 2).join(', ') : up ? `${up.title} is available as an upgrade` : 'Nothing to install', now.length ? 'warn' : 'good');
      setBadge('Su', now.length);
    } catch (e) { $('#suBox').innerHTML = errBox(e.message); setTile('Su', 'Error', e.message.slice(0, 80), 'bad'); }
    busy(btn, false);
  }
  const openSu = () => hk.open('x-apple.systempreferences:com.apple.Software-Update-Settings.extension');
  function renderSu() {
    const L = state.su.list, S = state.su.sel;
    $('#suInstall').disabled = !S.size;
    if (!L.length) { $('#suBox').innerHTML = `<div class="empty">${icon('check')}<div class="big">macOS is up to date</div><div>No updates waiting.</div></div>`; return; }
    $('#suBox').innerHTML = `<table class="tbl"><thead><tr><th class="ck"></th><th>Update</th><th class="num">Size</th><th class="num"></th></tr></thead><tbody>${
      L.map((u) => `<tr data-id="${esc(u.id)}" class="${S.has(u.id) ? 'sel' : ''}"><td class="ck">${u.restart ? '' : `<input type="checkbox" ${S.has(u.id) ? 'checked' : ''}>`}</td>
        <td><div class="nm">${esc(u.title)}</div><div class="pub">${u.version ? `Version ${esc(u.version)}` : ''}${u.restart ? ' · restarts the Mac' : ''}${u.upgrade ? ' · optional upgrade to a newer macOS. Check that their apps support it first.' : ''}</div></td>
        <td class="num">${u.size ? fmtBytes(u.size) : ''}</td><td class="num">${u.restart ? '<button class="btn sm" data-sys>Open System Settings</button>' : ''}</td></tr>`).join('')}</tbody></table>`;
    $$('#suBox [data-sys]').forEach((b) => b.addEventListener('click', openSu));
    $$('#suBox tbody tr').forEach((tr) => tr.addEventListener('click', () => { const id = tr.dataset.id; if (L.find((u) => u.id === id).restart) return; S.has(id) ? S.delete(id) : S.add(id); renderSu(); }));
  }
  $('#suCheck').addEventListener('click', checkSu);
  $('#suOpen').addEventListener('click', openSu);
  $('#suInstall').addEventListener('click', async () => {
    const ids = [...state.su.sel]; if (!ids.length) return;
    const prog = $('#suBusy'); prog.classList.remove('hidden'); $('.line', prog).textContent = 'Starting…'; $('.nums', prog).textContent = plural(ids.length, 'update');
    busy($('#suInstall'), true); busy($('#suCheck'), true);
    const off = hk.su.onProgress((l) => { $('.line', prog).textContent = l; });
    try { await hk.su.install(ids); toast(`${plural(ids.length, 'update')} installed.`); } catch (e) { toast('Install failed: ' + e.message); }
    off(); prog.classList.add('hidden'); busy($('#suInstall'), false); busy($('#suCheck'), false);
    window.WB.checkSu();
  });

  /* ── app updates ── */
  let storeApps = 0;
  const storeNote = () => (storeApps ? ` ${plural(storeApps, 'app')} from the App Store ${storeApps === 1 ? 'updates' : 'update'} there.` : '');
  const paintAuTile = () => { const n = state.au.list.length; setTile('Au', n ? plural(n, 'update') : 'Up to date', n ? state.au.list.slice(0, 3).map((a) => a.name).join(', ') + (n > 3 ? '…' : '') : 'Every app that could be checked is current', n ? 'warn' : 'good'); setBadge('Au', n); };
  async function checkAu() {
    if (state.au.running) return;
    const btn = $('#auCheck'); busy(btn, true);
    $('#auList').innerHTML = loading('Comparing your apps with the newest versions…');
    setTile('Au', '…', 'Checking…');
    try {
      const r = await hk.au.list(); storeApps = r.store;
      state.au.list = r.apps; state.au.status = {}; state.au.loaded = true; state.au.sel = new Set(r.apps.map((a) => a.path));
      renderAu(); paintAuTile();
    } catch (e) { $('#auList').innerHTML = errBox(e.message); setTile('Au', 'Error', e.message.slice(0, 80), 'bad'); }
    busy(btn, false);
  }
  function renderAu() {
    const L = state.au.list, S = state.au.sel, st = state.au.status, run = state.au.running;
    $('#auUpdate').disabled = !S.size || run; $('#auAll').disabled = !L.length || run;
    if (!L.length) { $('#auList').innerHTML = `<div class="empty">${icon('check')}<div class="big">Your apps are up to date</div><div>Apps that aren't in the public list can't be checked here.${storeNote()}</div></div>`; return; }
    const cell = (k) => { const s = st[k]; return !s ? '' : s === 'busy' ? '<span class="badge acc"><span class="dot busy"></span>Updating</span>' : s === 'wait' ? '<span class="badge">Queued</span>' : s.ok ? '<span class="badge good">Updated</span>' : '<span class="badge bad">Failed</span>'; };
    $('#auList').innerHTML = `<table class="tbl"><thead><tr><th class="ck"><input type="checkbox" id="auAllCk" ${S.size === L.length ? 'checked' : ''}></th><th>App</th><th>Version</th><th></th></tr></thead><tbody>${
      L.map((a) => `<tr data-id="${esc(a.path)}" class="${S.has(a.path) ? 'sel' : ''}"><td class="ck"><input type="checkbox" ${S.has(a.path) ? 'checked' : ''}></td>
        <td><div class="appcell">${letterIco(a.name, a.key)}<div class="txt"><div class="nm">${esc(a.name)}</div>${st[a.path] && st[a.path].message ? `<div class="pub bad">${esc(st[a.path].message)}</div>` : ''}</div></div></td>
        <td class="ver">${esc(a.version)} → <b>${esc(a.available)}</b></td><td class="num">${cell(a.path)}</td></tr>`).join('')}</tbody></table><div class="wb-row muted small">Each app closes before it updates. Save your work first.${storeNote()}</div>`;
    $('#auAllCk').addEventListener('change', (e) => { state.au.sel = new Set(e.target.checked ? L.map((a) => a.path) : []); renderAu(); });
    $$('#auList tbody tr').forEach((tr) => tr.addEventListener('click', () => { if (state.au.running) return; const id = tr.dataset.id; S.has(id) ? S.delete(id) : S.add(id); renderAu(); }));
  }
  async function runAu(ids) {
    if (!ids.length || !confirm(`Update ${plural(ids.length, 'app')}? Each one closes first, so save your work.`)) return;
    const st = state.au.status, prog = $('#auProg'); state.au.running = true; ids.forEach((id) => (st[id] = 'wait')); renderAu(); prog.classList.remove('hidden');
    const off = hk.au.onProgress(({ path, index, total, line }) => {
      if (st[path] !== 'busy') { ids.forEach((x) => { if (st[x] === 'busy') st[x] = ''; }); st[path] = 'busy'; renderAu(); }
      $('.nums', prog).textContent = `${index + 1} of ${total}`; $('.fill', prog).style.width = `${(index / total) * 100}%`;
      const a = state.au.list.find((x) => x.path === path); $('.line', prog).textContent = `${a ? a.name : path}: ${line}`;
    });
    let res = []; try { res = await hk.au.upgrade(ids); } catch (e) { toast('Update failed: ' + e.message); }
    off(); ids.forEach((id) => (st[id] = '')); res.forEach((r) => (st[r.path] = r)); state.au.running = false; $('.fill', prog).style.width = '100%';
    const ok = res.filter((r) => r.ok).length; if (res.length) toast(`${plural(ok, 'app')} updated${res.length - ok ? `, ${res.length - ok} failed` : ''}.`);
    res.filter((r) => r.ok).forEach((r) => state.au.sel.delete(r.path)); state.au.list = state.au.list.filter((a) => !(st[a.path] && st[a.path].ok));
    renderAu(); paintAuTile(); setTimeout(() => prog.classList.add('hidden'), 1500);
  }
  $('#auCheck').addEventListener('click', checkAu);
  $('#auUpdate').addEventListener('click', () => runAu([...state.au.sel]));
  $('#auAll').addEventListener('click', () => runAu(state.au.list.map((a) => a.path)));

  /* ── installed apps ── */
  const hue = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  function letterIco(name, key) {
    if (key && state.apps.icons[key]) return `<span class="ico img"><img src="${state.apps.icons[key]}" alt=""></span>`;
    const h = hue(name || '?');
    return `<span class="ico letter" style="--c1:hsl(${h} 75% 60%);--c2:hsl(${(h + 40) % 360} 70% 48%)">${esc((String(name || '?').match(/[A-Za-z0-9]/) || ['?'])[0].toUpperCase())}</span>`;
  }
  const appSize = (a) => state.apps.sizes[a.key] ?? null;

  async function loadApps() {
    state.apps.loading = true;
    const btn = $('#appsRefresh'); busy(btn, true);
    $('#appsList').innerHTML = loading('Reading installed apps…');
    setTile('Apps', '…', 'Reading…');
    try {
      state.apps.list = await hk.apps.list();
      state.apps.loaded = true;
      state.apps.sel.clear();
      renderApps();
      updateAppsTile();
      hk.apps.sizes().then(() => { renderApps(); updateAppsTile(); });
      loadIcons();
    } catch (e) { $('#appsList').innerHTML = errBox(e.message); setTile('Apps', 'Error', e.message.slice(0, 80), 'bad'); }
    state.apps.loading = false; busy(btn, false);
  }
  function updateAppsTile() {
    const L = state.apps.list;
    const total = L.reduce((n, a) => n + (appSize(a) || 0), 0);
    setTile('Apps', plural(L.length, 'app'), total ? `About ${fmtBytes(total)} on disk` : 'Measuring sizes…');
  }
  async function loadIcons() {
    const keys = state.apps.list.map((a) => a.key);
    let i = 0, dirty = false;
    const worker = async () => {
      while (i < keys.length) {
        const k = keys[i++];
        try { const d = await hk.apps.icon(k); if (d) { state.apps.icons[k] = d; dirty = true; } } catch {}
      }
    };
    const tick = setInterval(() => { if (dirty) { dirty = false; renderApps(); if (state.au.loaded && !state.au.running) renderAu(); } }, 400);
    await Promise.all([worker(), worker(), worker()]);
    clearInterval(tick); renderApps(); if (state.au.loaded && !state.au.running) renderAu();
  }
  let sizeT;
  hk.apps.onSize(({ key, size }) => {
    state.apps.sizes[key] = size;
    clearTimeout(sizeT); sizeT = setTimeout(() => { renderApps(); updateAppsTile(); }, 250);
  });

  function visibleApps() {
    const q = $('#appsQ').value.trim().toLowerCase();
    const hide = $('#appsHideSys').checked;
    let L = state.apps.list.filter((a) => (!hide || !a.apple) && (!q || (a.name + ' ' + a.publisher).toLowerCase().includes(q)));
    const { key, dir } = state.apps.sort;
    const val = { name: (a) => a.name.toLowerCase(), publisher: (a) => (a.publisher || '~').toLowerCase(), size: (a) => -(appSize(a) || 0), date: (a) => -(Date.parse(a.date) || 0), arch: (a) => ({ '32-bit': 0, Intel: 1 }[a.arch] ?? 2) }[key];
    L.sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * dir || a.name.localeCompare(b.name); });
    return L;
  }
  const archCell = (a) => (a.arch === 'Intel' ? `<span class="badge ${state.arm ? 'warn' : ''}" title="${state.arm ? 'Runs through Rosetta. Look for an Apple silicon version.' : ''}">Intel</span>` : a.arch === '32-bit' ? '<span class="badge bad" title="macOS no longer runs 32-bit apps">32-bit</span>' : `<span class="pub">${esc(a.arch || '')}</span>`);
  function renderApps() {
    if (!state.apps.loaded) return;
    const L = visibleApps(), S = state.apps.sel;
    const scroll = scroller().scrollTop;
    $('#appsCount').textContent = `${L.length} of ${state.apps.list.length} shown`;
    const sortKey = state.apps.sort.key;
    const th = (k, label, cls = '') => `<th class="sort ${cls}" data-k="${k}">${label}${sortKey === k ? `<span class="arr">${state.apps.sort.dir === 1 ? '↓' : '↑'}</span>` : ''}</th>`;
    const allOn = L.length && L.every((a) => S.has(a.key));
    $('#appsList').innerHTML = !L.length ? `<div class="empty"><div class="big">No apps match</div><div>Try a different search.</div></div>` :
      `<table class="tbl tbl-apps"><thead><tr><th class="ck"><input type="checkbox" id="appsAll" ${allOn ? 'checked' : ''}></th>${th('name', 'Name', 'c-name')}${th('publisher', 'Publisher', 'c-pub')}<th class="c-ver">Version</th>${th('arch', 'Made for', 'c-arch')}${th('date', 'Installed', 'c-date')}${th('size', 'Size', 'num c-size')}</tr></thead><tbody>${
      L.map((a) => {
        const sz = appSize(a);
        return `<tr data-k="${esc(a.key)}" class="${S.has(a.key) ? 'sel' : ''}"><td class="ck"><input type="checkbox" ${S.has(a.key) ? 'checked' : ''}></td>
        <td><div class="appcell">${letterIco(a.name, a.key)}<div class="txt"><div class="nm" title="${esc(a.name)}">${esc(a.name)}</div><div class="pub sub2">${[a.publisher, a.version].filter(Boolean).map(esc).join(' · ')}</div>${a.user ? '<div class="pub">Just for you</div>' : ''}</div></div></td>
        <td class="pub c-pub" title="${esc(a.publisher)}">${esc(a.publisher)}</td><td class="ver c-ver" title="${esc(a.version)}">${esc(a.version)}</td><td class="nowrap c-arch">${archCell(a)}</td><td class="nowrap pub c-date">${fmtDate(a.date)}</td>
        <td class="num">${sz ? fmtBytes(sz) : '<span class="muted">—</span>'}</td></tr>`;
      }).join('')}</tbody></table>`;
    scroller().scrollTop = scroll;
    const all = $('#appsAll');
    if (all) all.addEventListener('change', (e) => { L.forEach((a) => (e.target.checked ? S.add(a.key) : S.delete(a.key))); renderApps(); });
    $$('#appsList th.sort').forEach((h) => h.addEventListener('click', () => {
      const k = h.dataset.k; const s = state.apps.sort;
      if (s.key === k) s.dir *= -1; else { s.key = k; s.dir = 1; }
      $('#appsSort').value = k; renderApps();
    }));
    $$('#appsList tbody tr').forEach((tr) => tr.addEventListener('click', () => {
      const k = tr.dataset.k; S.has(k) ? S.delete(k) : S.add(k); renderApps();
    }));
    const selApps = state.apps.list.filter((a) => S.has(a.key));
    $('#appsSel').classList.toggle('hidden', !selApps.length);
    const selSize = selApps.reduce((n, a) => n + (appSize(a) || 0), 0);
    $('#appsSelTxt').innerHTML = `<b>${plural(selApps.length, 'app')}</b> selected${selSize ? ` · about ${fmtBytes(selSize)}` : ''}`;
  }
  $('#appsQ').addEventListener('input', renderApps);
  $('#appsHideSys').addEventListener('change', renderApps);
  $('#appsSort').addEventListener('change', (e) => { state.apps.sort = { key: e.target.value, dir: 1 }; renderApps(); });
  $('#appsRefresh').addEventListener('click', loadApps);
  $('#appsSelClear').addEventListener('click', () => { state.apps.sel.clear(); renderApps(); });

  /* uninstall flow */
  let plan = [];
  $('#appsUninstall').addEventListener('click', async () => {
    const keys = [...state.apps.sel]; if (!keys.length) return;
    const btn = $('#appsUninstall'); busy(btn, true);
    $('#unTitle').textContent = `Remove ${plural(keys.length, 'app')}`;
    $('#unBody').innerHTML = loading('Looking for each app\'s files…'); $('#unFoot').innerHTML = '';
    openPanel($('#unModal'));
    try { plan = await hk.apps.plan(keys); } catch (e) { $('#unBody').innerHTML = errBox(e.message); busy(btn, false); return; }
    busy(btn, false);
    renderPlan();
  });
  function renderPlan() {
    const total = () => plan.reduce((n, p) => n + p.folders.filter((f) => f.checked).reduce((m, f) => m + (f.size || 0), 0), 0);
    $('#unBody').innerHTML = `<div class="muted small">The app moves to the Trash, so you can put it back. Tick anything else of its you want to remove. Settings & data can include the owner's files.</div>` +
      plan.map((p, i) => `<div class="plan" data-i="${i}">
        <div class="ph">${letterIco(p.name, p.key)}<div class="grow"><div class="nm">${esc(p.name)}</div><div class="pub">${esc(p.publisher || '')}</div></div><span class="badge ${/Trash/.test(p.method) ? 'good' : 'warn'}">${esc(p.method)}</span></div>
        ${p.folders.length ? p.folders.map((f, j) => `<label class="folder"><input type="checkbox" data-j="${j}" ${f.checked ? 'checked' : ''} ${f.kind === 'App' ? 'disabled' : ''}><span class="p" title="${esc(f.path)}">${esc(f.path)}</span><span class="badge kind">${esc(f.kind)}</span><span class="sz">${fmtBytes(f.size)}</span></label>`).join('')
          : '<div class="folder muted">Nothing else found</div>'}
      </div>`).join('') +
      '';
    $('#unFoot').innerHTML = `<span class="grow muted" id="unTotal"></span><button class="btn ghost" data-cancel>Cancel</button><button class="btn bad" id="unGo">${icon('bin')}Remove ${plural(plan.length, 'app')}</button>`;
    const paintTotal = () => ($('#unTotal').textContent = total() ? `Frees about ${fmtBytes(total())} once the Trash is emptied` : '');
    paintTotal();
    $$('#unBody .plan input[data-j]').forEach((c) => c.addEventListener('change', () => {
      plan[+c.closest('.plan').dataset.i].folders[+c.dataset.j].checked = c.checked; paintTotal();
    }));
    $('[data-cancel]', $('#unFoot')).addEventListener('click', closePanels);
    $('#unGo').addEventListener('click', runUninstall);
  }
  async function runUninstall() {
    const items = plan.map((p) => ({ key: p.key, folders: p.folders.filter((f) => f.checked).map((f) => f.path) }));
    state.apps.running = true;
    $('#unTitle').textContent = 'Removing…';
    const row = (p) => `<div class="plan" id="up-${plan.indexOf(p)}"><div class="ph">${letterIco(p.name, p.key)}<div class="grow"><div class="nm">${esc(p.name)}</div><div class="status-line muted" data-st>Waiting</div></div></div></div>`;
    $('#unBody').innerHTML = `<div class="glass prog" style="box-shadow:none"><div class="top"><span class="lbl" id="unLbl">Starting…</span><span class="nums" id="unNums"></span></div><div class="bar"><div class="fill" id="unFill"></div></div></div>` + plan.map(row).join('');
    $('#unFoot').innerHTML = `<span class="grow muted small" id="unHint">macOS may ask for permission or a password.</span>`;
    const setSt = (i, html) => { const el = $(`#up-${i} [data-st]`); if (el) el.innerHTML = html; };
    const off = hk.apps.onProgress(({ key, name, index, total, stage, ok }) => {
      const i = plan.findIndex((p) => p.key === key);
      $('#unNums').textContent = `${index + 1} of ${total}`;
      $('#unFill').style.width = `${((index + (stage === 'done' ? 1 : 0.4)) / total) * 100}%`;
      if (stage === 'uninstalling') { $('#unLbl').textContent = `Removing ${name}`; setSt(i, `<span class="dot busy"></span>Moving to the Trash`); }
      if (stage === 'done' && !ok) setSt(i, '<span class="dot warn"></span>Not finished');
    });
    let res = [];
    try {
      res = await hk.apps.uninstall(items);
      const open = res.filter((r) => r.open);
      if (open.length && confirm(`${open.map((r) => r.name).join(', ')} didn't close. Force ${open.length > 1 ? 'them' : 'it'} to close and remove ${open.length > 1 ? 'them' : 'it'}?\n\nAnything not saved in ${open.length > 1 ? 'them' : 'it'} will be lost.`)) {
        const again = await hk.apps.uninstall(items.filter((x) => open.some((r) => r.key === x.key)).map((x) => ({ ...x, force: true })));
        res = res.map((r) => again.find((x) => x.key === r.key) || r);
      }
    } catch (e) { toast('Remove failed: ' + e.message); }
    off();
    state.apps.running = false;
    let freed = 0, removed = 0;
    res.forEach((r) => {
      const i = plan.findIndex((p) => p.key === r.key);
      freed += r.freed || 0; if (r.ok) removed++;
      const fails = (r.folders || []).filter((f) => !f.ok);
      setSt(i, `<span class="dot ${r.ok ? 'good' : 'warn'}"></span>${esc(r.message)}${r.freed ? ` · ${fmtBytes(r.freed)}` : ''}${fails.length ? ` · ${fails.length} item${fails.length > 1 ? 's' : ''} left behind (${esc(fails[0].error)})` : ''}`);
    });
    $('#unFill').style.width = '100%';
    $('#unTitle').textContent = 'Done';
    $('#unLbl').textContent = `${plural(removed, 'app')} removed${freed ? ` · empty the Trash to free ${fmtBytes(freed)}` : ''}`;
    $('#unFoot').innerHTML = `<span class="grow"></span><button class="btn primary" data-close2>Close</button>`;
    $('[data-close2]').addEventListener('click', () => { closePanels(); loadApps(); });
  }

  /* ── clean up (junk + Trash) ── */
  state.junk = { list: [], sel: new Set(JSON.parse(localStorage.getItem('hk-junk-sel') || 'null') || []), res: {}, first: !localStorage.getItem('hk-junk-sel') };
  const saveJunkSel = () => localStorage.setItem('hk-junk-sel', JSON.stringify([...state.junk.sel]));
  async function scanClean() {
    state.clean.scanned = true;
    busy($('#cleanScan'), true);
    await Promise.all([scanTemp(), scanTrash()]);
    busy($('#cleanScan'), false);
  }
  async function scanTemp() {
    $('#junkList').innerHTML = loading('Measuring junk files…');
    setTile('Temp', '…', 'Scanning…');
    try {
      const L = await hk.junk.scan();
      state.junk.list = L;
      if (state.junk.first) { state.junk.sel = new Set(L.filter((x) => x.on).map((x) => x.id)); state.junk.first = false; saveJunkSel(); }
      renderJunk();
    } catch (e) { $('#junkList').innerHTML = errBox(e.message); setTile('Temp', 'Error', e.message.slice(0, 80), 'bad'); }
  }
  function junkTotal() { return state.junk.list.filter((x) => state.junk.sel.has(x.id)).reduce((n, x) => n + x.size, 0); }
  state.junk.sort = JSON.parse(localStorage.getItem('hk-junk-sort') || '{"key":"size","dir":-1}');
  function renderJunk() {
    const S = state.junk.sel, so = state.junk.sort;
    const val = { name: (x) => x.name.toLowerCase(), files: (x) => x.files, size: (x) => x.size }[so.key] || (() => 0);
    const L = [...state.junk.list].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * so.dir; });
    const th = (k, label, cls = '') => `<th class="sort ${cls}" data-k="${k}">${label}${so.key === k ? `<span class="arr">${so.dir === 1 ? '↑' : '↓'}</span>` : ''}</th>`;
    const total = junkTotal();
    setTile('Temp', fmtBytes(total), `${plural(S.size, 'category', )} picked in Clean up`.replace('categorys', 'categories'), total > 1 << 30 ? 'warn' : '');
    $('#junkClean').disabled = !S.size || state.junk.running;
    $('#junkClean').innerHTML = `${icon('broom')}Clean ${total ? fmtBytes(total) : 'selected'}`;
    $('#junkList').innerHTML = `<table class="tbl"><thead><tr><th class="ck"><input type="checkbox" id="junkAll" ${L.every((x) => S.has(x.id)) ? 'checked' : ''}></th>${th('name', 'What')}${th('files', 'Files', 'num')}${th('size', 'Size', 'num')}</tr></thead><tbody>${
      L.map((x) => { const r = state.junk.res[x.id]; return `<tr class="junk-row ${S.has(x.id) ? 'sel' : ''}" data-id="${esc(x.id)}"><td class="ck"><input type="checkbox" ${S.has(x.id) ? 'checked' : ''}></td>
        <td><div class="nm">${esc(x.name)} ${x.running ? '<span class="badge warn">Open now: close it for a full clean</span>' : ''}</div><div class="pub">${esc(x.desc)}</div>
        ${r && r.note ? `<div class="res warn">${esc(r.note)}</div>` : r ? `<div class="res good">Freed ${fmtBytes(r.freed)}${r.skipped ? ` · ${r.skipped.toLocaleString()} in use, skipped` : ''}</div>` : ''}</td>
        <td class="num pub">${x.files.toLocaleString()}</td><td class="num">${fmtBytes(x.size)}</td></tr>`; }).join('')}</tbody></table>`;
    $$('#junkList th.sort').forEach((h) => h.addEventListener('click', () => {
      const k = h.dataset.k;
      state.junk.sort = so.key === k ? { key: k, dir: -so.dir } : { key: k, dir: k === 'name' ? 1 : -1 };
      localStorage.setItem('hk-junk-sort', JSON.stringify(state.junk.sort)); renderJunk();
    }));
    $('#junkAll').addEventListener('change', (e) => { state.junk.sel = new Set(e.target.checked ? L.map((x) => x.id) : []); saveJunkSel(); renderJunk(); });
    $$('#junkList tbody tr').forEach((tr) => tr.addEventListener('click', () => {
      if (state.junk.running) return;
      const id = tr.dataset.id; S.has(id) ? S.delete(id) : S.add(id); saveJunkSel(); renderJunk();
    }));
  }
  async function cleanJunk(btn) {
    const ids = [...state.junk.sel]; if (!ids.length) return;
    state.junk.running = true; busy(btn, true); busy($('#junkClean'), true);
    const prog = $('#junkProg'); prog.classList.remove('hidden');
    let k = 0;
    const off = hk.junk.onProgress(({ name }) => { k++; $('.lbl', prog).textContent = `Cleaning ${name}`; $('.nums', prog).textContent = `${k} of ${ids.length}`; $('.fill', prog).style.width = `${(k / ids.length) * 100}%`; });
    try {
      const res = await hk.junk.clean(ids);
      state.junk.res = {}; res.forEach((r) => (state.junk.res[r.id] = r));
      const freed = res.reduce((n, r) => n + r.freed, 0), skipped = res.reduce((n, r) => n + r.skipped, 0);
      toast(`Freed ${fmtBytes(freed)}${skipped ? ` · ${skipped.toLocaleString()} files in use were skipped` : ''}`);
    } catch (e) { toast('Clean up failed: ' + e.message); }
    off(); state.junk.running = false; busy(btn, false); busy($('#junkClean'), false);
    setTimeout(() => prog.classList.add('hidden'), 1500);
    const keep = state.junk.res; await scanTemp(); state.junk.res = keep; renderJunk();
  }
  async function scanTrash() {
    $('#trItems').textContent = 'Scanning…';
    setTile('Tr', '…', 'Scanning…');
    try {
      const r = await hk.trash.query();
      if (r.hidden) { $('#trSize').textContent = '—'; $('#trItems').textContent = "Full Disk Access is off, so its size can't be read"; $('#trEmpty').disabled = false; return setTile('Tr', 'Not measured', 'Needs Full Disk Access to read its size'); }
      $('#trSize').textContent = r.items ? fmtBytes(r.size) : 'Empty';
      $('#trItems').textContent = r.items ? plural(r.items, 'item') : 'Nothing in it';
      $('#trEmpty').disabled = !r.items;
      setTile('Tr', r.items ? fmtBytes(r.size) : 'Empty', r.items ? plural(r.items, 'item') : 'Nothing to delete');
    } catch (e) { $('#trItems').textContent = e.message; setTile('Tr', 'Error', e.message.slice(0, 80), 'bad'); }
  }
  async function emptyTrash(btn) {
    if (!confirm("Empty the Trash? Everything in it is deleted for good.")) return;
    busy(btn, true); busy($('#trEmpty'), true);
    try {
      const r = await hk.trash.empty();
      const msg = r.items ? `Trash emptied${r.freed ? ` · freed ${fmtBytes(r.freed)}` : ''}` : 'The Trash was already empty';
      $('#trRes').innerHTML = `<span class="good">${esc(msg)}</span>`; toast(msg);
    } catch (e) { $('#trRes').innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
    busy(btn, false); busy($('#trEmpty'), false);
    scanTrash();
  }
  $('#cleanScan').addEventListener('click', scanClean);
  $('#junkClean').addEventListener('click', (e) => cleanJunk(e.currentTarget));
  $('#trEmpty').addEventListener('click', (e) => emptyTrash(e.currentTarget));
  $('[data-quick="temp"]').addEventListener('click', async (e) => { if (!state.junk.list.length) await scanTemp(); cleanJunk(e.currentTarget); });
  $('[data-quick="trash"]').addEventListener('click', (e) => emptyTrash(e.currentTarget));

  /* ── cache viewer (CacheMonkey-style) ── */
  const cv = { loaded: false, scanning: false, sources: [], items: [], sel: new Set(), kind: '', shown: 240, last: null };
  const cvUrl = (id) => `hkc://f/${encodeURIComponent(id)}`;
  const cvFmtTime = (ms) => new Date(ms).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const cvSrcName = (id) => (cv.sources.find((s) => s.id === id) || {}).name || '';

  function cvVisible() {
    const src = $('#cvSrc').value, min = +$('#cvMin').value, sort = $('#cvSort').value;
    const L = cv.items.filter((x) => (!src || x.src === src) && (!cv.kind || x.kind === cv.kind) && x.size >= min);
    const by = { new: (a, b) => b.mtime - a.mtime, old: (a, b) => a.mtime - b.mtime, big: (a, b) => b.size - a.size, small: (a, b) => a.size - b.size }[sort];
    return L.sort(by);
  }

  async function scanCache() {
    if (cv.scanning) return;
    cv.scanning = true;
    const btn = $('#cvScan'); busy(btn, true);
    const prog = $('#cvProg'); prog.classList.remove('hidden');
    $('.fill', prog).style.width = '0%';
    $('#cvGrid').innerHTML = '';
    $('#cvSources').innerHTML = loading('Looking for app caches…');
    const off = hk.cache.onProgress(({ index, total, name }) => {
      $('.nums', prog).textContent = `${index + 1} of ${total}`;
      $('.fill', prog).style.width = `${(index / total) * 100}%`;
      $('.line', prog).textContent = name;
    });
    try {
      const r = await hk.cache.scan();
      cv.sources = r.sources; cv.items = r.items; cv.sel.clear(); cv.loaded = true; cv.shown = 240;
      const cur = $('#cvSrc').value;
      $('#cvSrc').innerHTML = '<option value="">All apps</option>' + cv.sources.filter((s) => s.media).sort((a, b) => b.media - a.media)
        .map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${s.media.toLocaleString()})</option>`).join('');
      if ([...$('#cvSrc').options].some((o) => o.value === cur)) $('#cvSrc').value = cur;
      renderCacheSources(); renderCache();
    } catch (e) { $('#cvSources').innerHTML = errBox(e.message); }
    off(); prog.classList.add('hidden');
    cv.scanning = false; busy(btn, false);
  }

  function renderCacheSources() {
    const S = cv.sources;
    const total = S.reduce((n, s) => n + s.size, 0), media = S.reduce((n, s) => n + s.media, 0);
    $('#cvSub').textContent = S.length ? `${plural(media, 'media file')} found in ${plural(S.length, 'app cache')} · ${fmtBytes(total)} of cache in all` : 'No app caches found. Use Add folder to look somewhere else.';
    if (!S.length) { $('#cvSources').innerHTML = ''; $('#cvSources').classList.add('hidden'); return; }
    $('#cvSources').classList.remove('hidden');
    const open = $('#cvSources details') ? $('#cvSources details').open : false;
    $('#cvSources').innerHTML = `<details class="cv-details" ${open ? 'open' : ''}><summary>${icon('folder')}App caches <span class="muted small">${plural(S.length, 'cache')} · ${fmtBytes(total)}</span></summary>
      <table class="tbl cv-src"><thead><tr><th>App</th><th class="num">Media</th><th class="num">Cache size</th><th class="num"></th></tr></thead><tbody>${
      S.slice().sort((a, b) => b.size - a.size).map((s) => `<tr data-s="${esc(s.id)}"><td><div class="nm">${esc(s.name)}${s.running ? ' <span class="badge warn">Open now</span>' : ''}</div><div class="pub mono" title="${esc(s.dir)}">${esc(s.dir)}</div></td>
        <td class="num">${s.media.toLocaleString()}</td><td class="num">${fmtBytes(s.size)}</td>
        <td class="num"><div class="acts"><button class="btn sm ghost" data-a="open">Open</button>${s.custom ? '<button class="btn sm ghost" data-a="rm">Remove</button>' : `<button class="btn sm" data-a="clear" ${s.size ? '' : 'disabled'}>Clear</button>`}</div></td></tr>`).join('')}</tbody></table></details>`;
    $$('#cvSources [data-a]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const s = cv.sources.find((x) => x.id === b.closest('tr').dataset.s);
      if (!s) return;
      if (b.dataset.a === 'open') return hk.cache.openDir(s.id);
      if (b.dataset.a === 'rm') { await hk.cache.removeDir(s.dir); return scanCache(); }
      if (!confirm(`Clear the ${s.name} cache (${fmtBytes(s.size)})?\n\nThe app downloads what it needs again. Anything you haven't saved from it here will be gone.`)) return;
      busy(b, true);
      try { const r = await hk.cache.clear(s.id); toast(`Cleared ${fmtBytes(r.freed)} from ${s.name}${r.skipped ? ` · ${plural(r.skipped, 'file')} in use were skipped` : ''}`); scanCache(); }
      catch (err) { toast(err.message); busy(b, false); }
    }));
  }

  function tileHtml(x) {
    const sel = cv.sel.has(x.id) ? ' sel' : '';
    let media;
    if (x.kind === 'image' || x.kind === 'gif') media = `<img loading="lazy" decoding="async" src="${cvUrl(x.id)}" alt="">`;
    else if (x.kind === 'video') media = `<video preload="metadata" muted src="${cvUrl(x.id)}#t=0.5"></video><div class="play">${icon('play')}</div>`;
    else media = `<div class="ph">${icon(x.kind === 'audio' ? 'music' : 'temp')}</div>`;
    return `<div class="cv-tile${sel}" data-id="${esc(x.id)}" title="${esc(cvSrcName(x.src))} · ${esc(cvFmtTime(x.mtime))}">${media}
      <span class="ck"><input type="checkbox" tabindex="-1" ${sel ? 'checked' : ''}></span>
      <div class="tag"><b>${esc(x.ext)}</b><span>${fmtBytes(x.size)}</span></div></div>`;
  }

  function renderCache() {
    if (!cv.loaded) return;
    const L = cvVisible();
    cv.last = L;
    const selSize = cv.items.filter((x) => cv.sel.has(x.id)).reduce((n, x) => n + x.size, 0);
    $('#cvCount').textContent = cv.sel.size ? `${cv.sel.size.toLocaleString()} selected · ${fmtBytes(selSize)}` : `${plural(L.length, 'file')} · ${fmtBytes(L.reduce((n, x) => n + x.size, 0))}`;
    $('#cvSave').disabled = !cv.sel.size; $('#cvDel').disabled = !cv.sel.size;
    $('#cvAll').checked = L.length > 0 && L.every((x) => cv.sel.has(x.id));
    const grid = $('#cvGrid');
    grid.classList.toggle('selecting', cv.sel.size > 0);
    if (!L.length) {
      grid.innerHTML = `<div class="glass empty" style="grid-column:1/-1">${icon('image')}<div class="big">Nothing here</div><div>${cv.items.length ? 'Try another app, type or size.' : 'No cached images or videos were found.'}</div></div>`;
      $('#cvMoreWrap').classList.add('hidden'); return;
    }
    const scroll = scroller().scrollTop;
    grid.innerHTML = L.slice(0, cv.shown).map(tileHtml).join('');
    scroller().scrollTop = scroll;
    $('#cvMoreWrap').classList.toggle('hidden', L.length <= cv.shown);
    $('#cvMore').textContent = `Show more (${(L.length - cv.shown).toLocaleString()} left)`;
  }

  function cvToggle(id) { cv.sel.has(id) ? cv.sel.delete(id) : cv.sel.add(id); const t = $(`.cv-tile[data-id="${CSS.escape(id)}"]`); if (t) { t.classList.toggle('sel', cv.sel.has(id)); $('input', t).checked = cv.sel.has(id); } renderCacheCounts(); }
  function renderCacheCounts() {
    const L = cv.last || [];
    const selSize = cv.items.filter((x) => cv.sel.has(x.id)).reduce((n, x) => n + x.size, 0);
    $('#cvCount').textContent = cv.sel.size ? `${cv.sel.size.toLocaleString()} selected · ${fmtBytes(selSize)}` : `${plural(L.length, 'file')} · ${fmtBytes(L.reduce((n, x) => n + x.size, 0))}`;
    $('#cvSave').disabled = !cv.sel.size; $('#cvDel').disabled = !cv.sel.size;
    $('#cvAll').checked = L.length > 0 && L.every((x) => cv.sel.has(x.id));
    $('#cvGrid').classList.toggle('selecting', cv.sel.size > 0);
  }

  function cvPreview(id) {
    const L = cv.last || [];
    const i = L.findIndex((x) => x.id === id);
    const x = L[i];
    if (!x) return;
    $('#cvPTitle').textContent = `${cvSrcName(x.src)} · ${x.ext.toUpperCase()} · ${fmtBytes(x.size)}`;
    const u = cvUrl(x.id);
    $('#cvPBody').innerHTML = x.kind === 'video' ? `<video src="${u}" controls autoplay></video>` : x.kind === 'audio' ? `<audio src="${u}" controls autoplay></audio>`
      : x.kind === 'other' ? `<div class="empty">${icon('temp')}<div>No preview for ${esc(x.ext.toUpperCase())} files. Save it to open it.</div></div>` : `<img src="${u}" alt="">`;
    $('#cvPFoot').innerHTML = `<div class="cv-meta">${esc(cvFmtTime(x.mtime))}${x.url ? ` · ${esc(x.url)}` : ''}</div>
      <button class="btn sm ghost" id="cvPPrev" ${i > 0 ? '' : 'disabled'}>‹ Prev</button><button class="btn sm ghost" id="cvPNext" ${i < L.length - 1 ? '' : 'disabled'}>Next ›</button>
      <button class="btn sm ghost" id="cvPShow">${icon('folder')}Show file</button><button class="btn sm" id="cvPDel">${icon('bin')}Delete</button><button class="btn sm primary" id="cvPSave">${icon('save')}Save</button>`;
    $('#cvPPrev').onclick = () => cvPreview(L[i - 1].id);
    $('#cvPNext').onclick = () => cvPreview(L[i + 1].id);
    $('#cvPShow').onclick = () => hk.cache.reveal(x.id);
    $('#cvPSave').onclick = () => cvSave([x.id], false);
    $('#cvPDel').onclick = async () => { const ok = await cvDelete([x.id]); if (ok) { const n = L[i + 1] || L[i - 1]; n && n.id !== x.id ? cvPreview(n.id) : closeCvModal(); } };
    openPanel($('#cvModal'));
  }
  function closeCvModal() { closePanels(); }
  const cvObs = new MutationObserver(() => { if (!$('#cvModal').classList.contains('open')) $('#cvPBody').innerHTML = ''; });
  cvObs.observe($('#cvModal'), { attributes: true, attributeFilter: ['class'] });

  async function cvSave(ids, pick) {
    try {
      const r = await hk.cache.save(ids, pick);
      if (r) toast(`Saved ${plural(r.saved, 'file')} to ${r.dir}${r.failed ? ` · ${r.failed} couldn't be read` : ''}`);
    } catch (e) { toast(e.message); }
  }
  async function cvDelete(ids) {
    if (!confirm(`Delete ${plural(ids.length, 'file')} from the app caches? This can't be undone.`)) return false;
    try {
      const r = await hk.cache.del(ids);
      const gone = new Set(r.ids || []);
      cv.items = cv.items.filter((x) => !gone.has(x.id));
      ids.forEach((id) => cv.sel.delete(id));
      toast(`Deleted ${plural(r.deleted, 'file')} · ${fmtBytes(r.freed)} freed${r.skipped ? ` · ${r.skipped} skipped because their app is open or the file is in use (Scan again to see them)` : ''}`);
      renderCache();
      return true;
    } catch (e) { toast(e.message); return false; }
  }

  $('#cvScan').addEventListener('click', scanCache);
  $('#cvAdd').addEventListener('click', async () => { const d = await hk.cache.addDir(); if (d) { toast(`Added ${d}`); scanCache(); } });
  ['#cvSrc', '#cvSort', '#cvMin'].forEach((s) => $(s).addEventListener('change', () => { cv.shown = 240; renderCache(); }));
  $$('#cvKind button').forEach((b) => b.addEventListener('click', () => { cv.kind = b.dataset.k; $$('#cvKind button').forEach((x) => x.classList.toggle('on', x === b)); cv.shown = 240; renderCache(); }));
  $('#cvAll').addEventListener('change', (e) => { (cv.last || []).forEach((x) => (e.target.checked ? cv.sel.add(x.id) : cv.sel.delete(x.id))); renderCache(); });
  $('#cvMore').addEventListener('click', () => { cv.shown += 240; renderCache(); });
  $('#cvSave').addEventListener('click', (e) => cvSave([...cv.sel], e.shiftKey));
  $('#cvSave').title = 'Saves to Pictures/Cache Finds. Shift+click to pick a folder.';
  $('#cvDel').addEventListener('click', () => cvDelete([...cv.sel]));
  $('#cvGrid').addEventListener('error', (e) => { // a file that can't be shown (cut short, or a format this window can't draw)
    const m = e.target; if (!/^(IMG|VIDEO)$/.test(m.tagName)) return;
    const ph = document.createElement('div'); ph.className = 'ph'; ph.innerHTML = icon('image'); m.replaceWith(ph);
  }, true);
  $('#cvGrid').addEventListener('click', (e) => {
    const t = e.target.closest('.cv-tile');
    if (!t) return;
    if (e.target.closest('.ck') || e.metaKey || e.ctrlKey || e.shiftKey || cv.sel.size) cvToggle(t.dataset.id);
    else cvPreview(t.dataset.id);
  });

  /* ── startup items ── */
  state.st = { list: [], loaded: false };
  async function loadStartup() {
    const btn = $('#stRefresh'); busy(btn, true);
    $('#stList').innerHTML = loading('Reading startup items… macOS may ask to allow this once.');
    try { const r = await hk.startup.list(true); state.st.list = r.items; state.st.login = r.login; state.st.loaded = true; renderStartup(); }
    catch (e) { $('#stList').innerHTML = errBox(e.message); }
    busy(btn, false);
  }
  function renderStartup() {
    const L = [...state.st.list].sort((a, b) => (b.enabled - a.enabled) || a.name.localeCompare(b.name));
    const note = state.st.login === 'ok' ? '' : `<div class="wb-row"><span class="grow muted small">Login items aren't listed because macOS didn't allow it. Turn on System Events for this app under Automation.</span><button class="btn sm" id="stAllow">Open settings</button></div>`;
    $('#stList').innerHTML = (!L.length ? `<div class="empty">${icon('check')}<div class="big">Nothing added starts with this Mac</div></div>` : `<table class="tbl"><thead><tr><th>Item</th><th>Type</th><th class="num">On</th></tr></thead><tbody>${
      L.map((a) => { const i = state.st.list.indexOf(a); return `<tr><td><div class="appcell">${letterIco(a.name)}<div class="txt"><div class="nm">${esc(a.name)}</div><div class="pub" title="${esc(a.command)}">${esc(a.publisher || a.command)}</div></div></div></td>
        <td class="pub nowrap">${esc(a.where)}</td>
        <td class="num"><label class="tog"><input type="checkbox" data-i="${i}" ${a.enabled ? 'checked' : ''}><span></span></label></td></tr>`; }).join('')}</tbody></table>`) + note;
    const al = $('#stAllow'); if (al) al.addEventListener('click', () => hk.open('x-apple.systempreferences:com.apple.preference.security?Privacy_Automation'));
    $$('#stList input[data-i]').forEach((c) => c.addEventListener('change', async () => {
      const a = state.st.list[+c.dataset.i];
      c.disabled = true;
      try { await hk.startup.set(a, c.checked); a.enabled = c.checked; toast(`${a.name} ${c.checked ? 'will start' : "won't start"} with the Mac`); }
      catch (e) { c.checked = !c.checked; toast("Couldn't change it: " + e.message); }
      c.disabled = false;
    }));
  }
  $('#stRefresh').addEventListener('click', loadStartup);
  $('#stOpen').addEventListener('click', () => hk.open('x-apple.systempreferences:com.apple.LoginItems-Settings.extension'));

  /* ── overview ── */
  async function checkAll() {
    const btn = $('#checkAll'); busy(btn, true);
    $('#ovSub').textContent = 'Checking… macOS updates can take a minute.';
    state.clean.scanned = true;
    await Promise.allSettled([window.WB.checkHealth(), window.WB.checkSu(), checkAu(), state.apps.loading ? null : window.WB.loadApps(), scanTemp(), scanTrash()]);
    $('#ovSub').textContent = `Last checked ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    busy(btn, false);
  }
  $('#checkAll').addEventListener('click', checkAll);

  /* ── self-update ── */
  let upd = null;
  const updBar = $('#updateBar');
  hk.update.onAvailable((u) => {
    upd = u;
    $('#updVer').textContent = u.version;
    $('#updNotes').textContent = (u.notes || '').trim();
    $('#updNotesBtn').classList.toggle('hidden', !(u.notes || '').trim());
    $('#updState').textContent = `Version ${u.version} is ready to install`;
    updBar.classList.remove('hidden');
  });
  hk.update.auto().then((v) => ($('#updAuto').checked = v)).catch(() => {});
  $('#updAuto').addEventListener('change', (e) => hk.update.auto(e.target.checked));
  hk.update.onProgress((l) => { $('#updState').textContent = l; });
  hk.update.previous().then((v) => { $('#updBackRow').classList.toggle('hidden', !v); $('#updBackVer').textContent = v; }).catch(() => {});
  $('#updBack').addEventListener('click', async () => {
    if (!confirm(`Go back to version ${$('#updBackVer').textContent}? The app will restart. Your settings, reports and tools stay.`)) return;
    busy($('#updBack'), true);
    try { await hk.update.goBack(); } catch (e) { toast(e.message); busy($('#updBack'), false); }
  });
  hk.update.onBack(({ version, now }) => { const text = `Version ${version} didn't open, so ${now} was put back. You'll be asked again when there is a newer one.`; $('#updState').textContent = text; toast(text, 12000); });
  $('#updNotesBtn').addEventListener('click', () => $('#updNotes').classList.toggle('hidden'));
  $('#updLater').addEventListener('click', () => updBar.classList.add('hidden'));
  $('#updBtn').addEventListener('click', async () => {
    if (!upd) return;
    busy($('#updBtn'), true);
    $('#updBtn').textContent = 'Installing… the app will restart';
    try { await hk.update.install(); } catch (e) { toast(e.message); busy($('#updBtn'), false); $('#updBtn').textContent = 'Update now'; }
  });
  hk.update.beta().then((v) => ($('#updBeta').checked = v)).catch(() => {});
  $('#updBeta').addEventListener('change', async (e) => { e.target.checked = await hk.update.beta(e.target.checked); upd = null; updBar.classList.add('hidden'); $('#updCheck').click(); });
  $('#kitOpen').addEventListener('click', () => hk.kit());
  $('#updCheck').addEventListener('click', async () => {
    busy($('#updCheck'), true);
    try {
      const r = await hk.update.check();
      if (!r.found) $('#updState').textContent = `Up to date (checked ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})`;
    } catch (e) { $('#updState').textContent = e.message; }
    busy($('#updCheck'), false);
  });

  window.WB = { $, $$, esc, icon, fmtBytes, plural, toast, busy, loading, errBox, setTile, setBadge, show, state, openPanel, enhanceSelect };
  // a check that's already running is shared, not started twice
  const inflight = {}, share = (k, f) => () => inflight[k] || (inflight[k] = Promise.resolve(f()).finally(() => { inflight[k] = null; }));
  window.WB.checkSu = share('su', checkSu); window.WB.loadApps = share('apps', loadApps);

  const openAccess = () => { $('#howTitle').textContent = 'Full Disk Access'; $('#howBody').innerHTML = `<p>Without it, macOS hides the Trash, some crash reports and other private folders. The rest still works.</p><ol class="gd-how"><li>Choose Open settings below.</li><li>Turn on Mac Workbench. Not in the list? Choose + and pick it.</li><li>Quit and open Mac Workbench again.</li></ol><div class="gd-acts"><button class="btn primary" id="faOpen">Open settings</button></div>`; $('#faOpen').addEventListener('click', () => hk.open('x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles')); openPanel($('#howModal')); };
  $('#accessBadge').addEventListener('click', openAccess); $('#aboutFullBtn').addEventListener('click', () => { closePanels(); openAccess(); });

  /* ── start ── */
  (async () => {
    if (document.readyState === 'loading') await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
    try {
      const info = await hk.info();
      $('#verFoot').textContent = `Version ${info.version}`;
      $('#aboutVer').textContent = info.version;
      state.arm = info.arm; $('#aboutKit').textContent = info.kit;
      $('#aboutFull').textContent = info.full ? 'On' : 'Off';
      if (!info.full) { const b = $('#accessBadge'); b.classList.remove('hidden'); b.innerHTML = `${icon('shield')}Limited access`; $('svg', b).style.cssText = 'width:12px;height:12px'; }
      const h = new Date().getHours();
      $('#ovTitle').textContent = `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}${info.user ? ', ' + info.user : ''}`;
    } catch {}
    hk.update.opened().catch(() => {});
    if (optAuto.checked) checkAll();
  })();
})();
