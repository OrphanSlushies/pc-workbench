/* Mac Workbench — Disk space page: ring chart, sorted list and file types */
(() => {
  const { $, $$, esc, icon, plural, toast, loading, errBox } = window.WB, D = window.hk.disk;
  const S = { drives: null, picked: null, cur: null, view: null, busy: false, run: 0, sort: 'size', full: true };
  const COLORS = ['#6ea8ff', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#22d3ee', '#fb923c', '#a3e635', '#f87171', '#818cf8', '#2dd4bf', '#e879f9'];
  const pick = (i) => COLORS[i % COLORS.length], fileColor = (i) => `color-mix(in srgb, ${pick(i)} 45%, #9aa4c0)`, SMALL = 'color-mix(in srgb, var(--text) 20%, transparent)';
  const pct = (a, b) => (b ? (a / b) * 100 : 0), fmtPct = (p) => (p >= 10 ? p.toFixed(0) : p >= 1 ? p.toFixed(1) : p > 0 ? '<1' : '0') + '%';
  // counted the way Finder does, 1 GB = 1,000 MB
  const size = (b) => { if (b < 1000) return `${b} B`; const u = ['KB', 'MB', 'GB', 'TB']; let i = -1; do { b /= 1000; i++; } while (b >= 999.5 && i < 3); return `${b >= 100 ? b.toFixed(0) : b >= 10 ? b.toFixed(1) : b.toFixed(2)} ${u[i]}`; };
  const parent = (p) => p.slice(0, p.lastIndexOf('/')) || '/', join = (a, b) => (a === '/' ? '/' : a + '/') + b;
  const label = (p) => { const d = (S.drives || []).find((x) => x.path === p); return d ? d.name : p === '/' ? 'This Mac' : p.split('/').pop(); };

  function donut(used, total) {
    const r = 26, c = 2 * Math.PI * r, p = total ? used / total : 0, col = p > 0.9 ? 'var(--bad)' : p > 0.75 ? 'var(--warn)' : 'var(--accent)';
    return `<svg class="ds-donut" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--ds-track)" stroke-width="9"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/><text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle" class="ds-donut-t">${Math.round(p * 100)}%</text></svg>`;
  }
  async function loadDrives() {
    $('#dsDrives').innerHTML = loading('Reading your drives…');
    try { S.drives = await D.drives(); paintDrives(); } catch (e) { S.drives = null; $('#dsDrives').innerHTML = `<div class="glass card">${errBox(e.message)}</div>`; }
  }
  function paintDrives() {
    if (!S.drives) return;
    $('#dsDrives').innerHTML = S.drives.map((d) => { const used = d.size - d.free, on = S.picked === d.path;
      return `<div class="glass ds-drive${on ? ' on' : ''}">${donut(used, d.size)}<div class="grow"><div class="nm" title="${esc(d.name)}">${esc(d.name)}</div><div class="muted small">${size(d.free)} free of ${size(d.size)}</div></div><button class="btn sm${on ? '' : ' primary'}" data-scan="${esc(d.path)}">${on ? 'Rescan' : 'Scan'}</button></div>`; }).join('');
    $$('#dsDrives [data-scan]').forEach((b) => b.addEventListener('click', () => scan(b.dataset.scan)));
  }

  async function scan(p) {
    const me = ++S.run; if (S.busy) await D.cancel();
    S.busy = true; S.picked = p; S.cur = null; S.view = null; paintDrives();
    $('#dsStop').classList.remove('hidden'); $('#dsMain').classList.add('hidden'); $('#dsTypes').classList.add('hidden'); $('#dsNote').classList.add('hidden');
    const prog = $('#dsProg'); prog.classList.remove('hidden'); $('.lbl', prog).textContent = `Scanning ${label(p)}`; $('.nums', prog).textContent = ''; $('.line', prog).textContent = 'Starting…';
    $('#dsSub').textContent = 'You can look around while it scans. macOS may ask to allow some folders.';
    const off = D.onProgress((x) => { if (me !== S.run) return; $('.nums', prog).textContent = `${x.files.toLocaleString()} files · ${size(x.bytes)}`; $('.line', prog).textContent = x.current; });
    const live = setInterval(() => refresh(), 1500); let r = null;
    try { r = await D.scan(p); } catch (e) { if (me === S.run) { toast(e.message); $('#dsSub').textContent = e.message; } }
    off(); clearInterval(live); if (me !== S.run) return;
    S.busy = false; prog.classList.add('hidden'); $('#dsStop').classList.add('hidden');
    if (r && !r.cancelled) { $('#dsSub').textContent = `${size(r.size)} in ${plural(r.files, 'file')} · scanned in ${r.seconds < 60 ? `${Math.max(1, r.seconds)} s` : `${Math.round(r.seconds / 60)} min`}`; paintNote(p, r); }
    if (r && r.cancelled) $('#dsSub').textContent = 'Stopped early, so these sizes are not complete.';
    await refresh(); paintKinds();
  }
  // the scan can't see everything a drive reports as used, so say what the difference is
  function paintNote(p, r) {
    const d = (S.drives || []).find((x) => x.path === p), gap = d ? d.size - d.free - r.size : 0, T = [];
    if (gap > 2e9) T.push(`macOS reports ${size(gap)} more in use than this scan found. That's space it keeps for itself, like snapshots and memory files${S.full ? '' : ', plus private folders it hides from this app'}.`);
    else if (r.unread && !S.full) T.push(`${plural(r.unread, 'private folder')} couldn't be read.`);
    $('#dsNote').classList.toggle('hidden', !T.length); if (!T.length) return;
    $('#dsNote').innerHTML = `<span class="grow">${esc(T.join(' '))}</span>${S.full ? '' : '<button class="btn sm" id="dsAccess">Show private folders</button>'}`;
    const b = $('#dsAccess'); if (b) b.addEventListener('click', () => $('#accessBadge').click());
  }

  async function refresh() {
    try {
      const me = S.run, st = await D.state(); if (!st || me !== S.run) return; if (!S.cur) S.cur = st.path;
      const v = await D.view(S.cur); if (me !== S.run) return; if (!v) { if (S.cur !== st.path) { S.cur = st.path; return refresh(); } return; }
      if (v.path === S.cur) { S.view = v; paint(); }
    } catch (e) { toast(e.message); }
  }
  const go = (p) => { S.cur = p; refresh(); const b = $('#v-disk .vbody'); if (b) b.scrollTop = 0; };

  async function paintKinds() {
    const T = await D.kinds().catch(() => []), max = T.length ? T[0].size : 1; $('#dsTypes').classList.toggle('hidden', !T.length);
    $('#dsTypes').innerHTML = `<div class="ds-h">File types <span class="muted small">whole scan, largest first</span></div>${T.map((t, i) => `<div class="ds-type"><span class="ext"><i style="background:${pick(i)}"></i>${t.ext ? '.' + esc(t.ext) : 'No extension'}</span><span class="bar"><span style="width:${pct(t.size, max).toFixed(1)}%;background:${pick(i)}"></span></span><span class="num">${size(t.size)}</span><span class="num muted">${plural(t.files, 'file')}</span></div>`).join('')}`;
  }

  /* rings: this folder in the middle, then three levels of what's inside */
  function arc(c, r0, r1, a0, a1) {
    if (a1 - a0 >= Math.PI * 2 - 1e-4) a1 = a0 + Math.PI * 2 - 1e-3; const big = a1 - a0 > Math.PI ? 1 : 0, p = (r, a) => `${(c + r * Math.sin(a)).toFixed(2)},${(c - r * Math.cos(a)).toFixed(2)}`;
    return `M${p(r0, a0)}L${p(r1, a0)}A${r1},${r1} 0 ${big} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${big} 0 ${p(r0, a0)}Z`;
  }
  function rings(v) {
    const C = 190, R0 = 62, W = 38, segs = [];
    const walk = (list, total, a, span, lvl, ci) => list.forEach((c, i) => { const w = total ? span * (c.size / total) : 0, k = lvl === 1 ? i : ci; if (w >= 0.01) { segs.push({ c, lvl, a0: a, a1: a + w, k }); if (c.children) walk(c.children, c.size, a, w, lvl + 1, k); } a += w; });
    walk(v.children, v.size, 0, Math.PI * 2, 1, 0);
    const fill = (g) => (g.c.small ? SMALL : !g.c.dir ? fileColor(g.k) : g.lvl === 1 ? pick(g.k) : `color-mix(in srgb, ${pick(g.k)} ${100 - (g.lvl - 1) * 22}%, #0b1020)`);
    return { segs, html: `<svg class="ds-sun" viewBox="0 0 380 380">${segs.map((g, i) => `<path class="ds-seg${g.c.dir ? ' dir' : ''}" data-k="${i}" d="${arc(C, R0 + (g.lvl - 1) * W + 1, R0 + g.lvl * W - 1, g.a0 + 0.003, g.a1 - 0.003)}" fill="${fill(g)}"/>`).join('')}<circle class="ds-center" cx="${C}" cy="${C}" r="${R0 - 4}"/><text class="ds-c1" x="${C}" y="${C - (v.path === v.root ? -6 : 8)}" text-anchor="middle">${esc(size(v.size))}</text>${v.path === v.root ? '' : `<text class="ds-c2" x="${C}" y="${C + 14}" text-anchor="middle">▲ Up</text>`}</svg>` };
  }
  function crumbs(v) {
    const rel = v.path === v.root ? [] : v.path.slice(v.root === '/' ? 1 : v.root.length + 1).split('/'); let at = v.root;
    return [`<button class="crumb" data-p="${esc(at)}">${esc(label(at))}</button>`, ...rel.map((n) => { at = join(at, n); return `<span class="sep">›</span><button class="crumb" data-p="${esc(at)}">${esc(n)}</button>`; })].join('');
  }
  function paint() {
    const v = S.view; $('#dsMain').classList.remove('hidden'); $('#dsUp').disabled = v.path === v.root;
    $('#dsCrumbs').innerHTML = crumbs(v); $$('#dsCrumbs .crumb').forEach((b) => b.addEventListener('click', () => go(b.dataset.p)));
    const L = v.children.map((c, i) => ({ c, i })), sort = { name: (a, b) => a.c.name.localeCompare(b.c.name), files: (a, b) => b.c.files - a.c.files }[S.sort]; if (sort) L.sort(sort);
    const R = rings(v); $('#dsChart').innerHTML = R.html + '<div class="ds-tip hidden" id="dsTip"></div>';
    $('#dsList').innerHTML = !L.length ? `<div class="empty">${S.busy ? 'Nothing counted here yet' : 'Nothing here takes up space'}</div>` : `<table class="tbl ds-tbl"><thead><tr><th>Name</th><th class="c-bar">Share</th><th class="num">Size</th><th class="num c-files">Files</th><th></th></tr></thead><tbody>${L.map(({ c, i }) => { const share = pct(c.size, v.size);
      return `<tr data-i="${i}" class="${c.dir ? 'dir' : ''}"><td><div class="ds-name"><i style="background:${c.small ? SMALL : c.dir ? pick(i) : fileColor(i)}"></i>${icon(c.dir ? 'folder' : 'file')}<span class="nm" title="${esc(c.small ? '' : c.path)}">${esc(c.name)}</span></div></td><td class="c-bar"><span class="ds-bar"><span style="width:${Math.max(share, 0.5).toFixed(1)}%"></span></span><span class="muted small">${fmtPct(share)}</span></td><td class="num">${size(c.size)}</td><td class="num c-files muted">${c.dir || c.small ? c.files.toLocaleString() : ''}</td><td class="num"><div class="ds-acts">${c.small ? '' : `<button class="btn sm ghost" data-a="show" title="Show in Finder" aria-label="Show in Finder">${icon('ext')}</button><button class="btn sm ghost${c.lock ? ' locked' : ''}" data-a="del" title="${esc(c.lock || 'Move to the Trash')}" aria-label="Move to the Trash">${icon('bin')}</button>`}</div></td></tr>`; }).join('')}</tbody></table>`;

    const tip = $('#dsTip'), rows = new Map($$('#dsList tbody tr').map((r) => [+r.dataset.i, r])), segs = $$('#dsChart .ds-seg');
    segs.forEach((el) => { const g = R.segs[+el.dataset.k];
      el.addEventListener('mouseenter', () => { tip.innerHTML = `<b>${esc(g.c.name)}</b><span>${size(g.c.size)} · ${fmtPct(pct(g.c.size, v.size))} of this folder</span>`; tip.classList.remove('hidden'); const r = rows.get(g.k); if (r) r.classList.add('hl'); });
      el.addEventListener('mousemove', (e) => { const r = $('#dsChart').getBoundingClientRect(); tip.style.left = Math.min(e.clientX - r.left + 14, r.width - tip.offsetWidth) + 'px'; tip.style.top = e.clientY - r.top + 12 + 'px'; });
      el.addEventListener('mouseleave', () => { tip.classList.add('hidden'); const r = rows.get(g.k); if (r) r.classList.remove('hl'); });
      el.addEventListener('click', () => { if (g.c.dir) go(g.c.path); });
    });
    $('#dsChart .ds-center').addEventListener('click', () => { if (v.path !== v.root) go(parent(v.path)); });
    rows.forEach((tr, i) => { const c = v.children[i];
      tr.addEventListener('mouseenter', () => segs.forEach((el) => el.classList.toggle('dim', R.segs[+el.dataset.k].k !== i))); tr.addEventListener('mouseleave', () => segs.forEach((el) => el.classList.remove('dim')));
      tr.addEventListener('click', (e) => { const a = e.target.closest('[data-a]'); if (a && a.dataset.a === 'del') return remove(c); if (a) return D.reveal(c.path); if (c.dir) go(c.path); });
    });
  }
  async function remove(c) {
    if (c.lock) return toast(c.lock); if (S.busy) return toast('Wait for the scan to finish, or stop it.');
    if (!confirm(`Move this ${c.dir ? 'folder' : 'file'} to the Trash?\n\n${c.path}\n${size(c.size)}${c.dir ? ` in ${plural(c.files, 'file')}` : ''}\n\nIf it's kept in iCloud, it also goes from the owner's other devices.`)) return;
    try { const r = await D.trash(c.path); toast(`Moved ${size(r.size)} to the Trash. Empty the Trash to free the space.`); await refresh(); } catch (e) { toast(e.message); }
  }

  $('#dsPick').addEventListener('click', async () => { try { const p = await D.pick(); if (p) scan(p); } catch (e) { toast(e.message); } });
  $('#dsStop').addEventListener('click', () => D.cancel());
  $('#dsUp').addEventListener('click', () => { if (S.view && S.view.path !== S.view.root) go(parent(S.view.path)); });
  $('#dsSort').addEventListener('change', (e) => { S.sort = e.target.value; if (S.view) paint(); });
  window.hk.info().then((i) => { S.full = i.full; }).catch(() => {});
  window.WB.disk = { show: () => { if (!S.drives) loadDrives(); }, scan };
})();
