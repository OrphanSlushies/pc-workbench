/* Mac Workbench — health, repairs, backup, tools and new Mac setup */
(() => {
  const { $, $$, esc, icon, fmtBytes, plural, toast, busy, loading, errBox, setTile, setBadge, show } = window.WB;
  const hk = window.hk, B = hk.bench;
  const bar = (p, on, txt) => { p.classList.toggle('hidden', !on); if (txt != null) $('.line', p).textContent = txt; };
  const group = (list) => { const m = new Map(); list.forEach((x) => (m.get(x.group) || m.set(x.group, []).get(x.group)).push(x)); return [...m]; };

  /* ── health ── */
  let health = null, healthBusy = false;
  async function checkHealth() {
    if (healthBusy) return; healthBusy = true;
    const btn = $('#hlRun'); busy(btn, true); $('#hlSave').disabled = true;
    setTile('Hl', '…', 'Checking…');
    $('#hlBox').innerHTML = loading('Checking this Mac… about a minute.');
    const off = B.onProgress((l) => { const e = $('#hlBox .loading'); if (e) e.lastChild.textContent = l; });
    try {
      paintHealth(await B.health());
    } catch (e) { $('#hlBox').innerHTML = `<div class="glass card">${errBox(e.message)}</div>`; setTile('Hl', 'Error', e.message.slice(0, 80), 'bad'); }
    off(); busy(btn, false); healthBusy = false;
  }
  const changes = (j) => { const R = j && j.rows ? j.rows : [], moved = R.filter((r) => r.before !== r.after); if (!moved.length && !(j && j.log.length)) return '';
    return `<div class="glass card"><h3 class="wb-h">Before and after <span class="muted small">since ${esc(new Date(j.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span></h3>${moved.length ? `<table class="tbl"><tbody>${moved.map((r) => `<tr><td class="pub wb-k">${esc(r.what)}</td><td>${esc(r.before)} → <b class="${r.good === true ? 'good' : r.good === false ? 'bad' : ''}">${esc(r.after)}</b></td></tr>`).join('')}</tbody></table>` : ''}${j.log.length ? `<div class="wb-row"><ul class="wb-log">${j.log.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul></div>` : ''}<div class="wb-row"><span class="grow muted small">Included in the saved report.</span><button class="btn sm ghost" id="hlNew">Start a new comparison</button></div></div>`; };
  function paintHealth(r) {
      health = r; if (window.WB.onHealth) window.WB.onHealth(health.raw);
      const f = health.findings, fix = f.filter((x) => x.level === 'fix').length;
      $('#hlBox').innerHTML = `<div class="glass card wb-find">${f.length ? f.map((x) => `<div class="wb-row"><span class="badge ${x.level === 'fix' ? 'bad' : 'warn'}">${x.level === 'fix' ? 'Fix' : 'Check'}</span><span class="grow">${esc(x.text)}</span>${x.go ? `<button class="btn sm" data-goto="${x.go}">Open page</button>` : ''}</div>`).join('')
        : `<div class="empty">${icon('check')}<div class="big">No problems found</div><div>In the items checked.</div></div>`}${health.unread.length ? `<div class="wb-row muted small">Couldn't read: ${esc(health.unread.join(', '))}</div>` : ''}</div>${changes(health.job)}${
        health.tables.map((t) => `<div class="glass card"><h3 class="wb-h">${esc(t.title)}</h3><table class="tbl"><tbody>${t.rows.map((r) => `<tr><td class="pub wb-k">${esc(r[0])}</td><td>${esc(r[1] || '—')}</td></tr>`).join('')}</tbody></table></div>`).join('')}`;
      $$('#hlBox [data-goto]').forEach((b) => b.addEventListener('click', () => show(b.dataset.goto)));
      $('#hlSave').disabled = false;
      setTile('Hl', f.length ? plural(f.length, 'item') : 'Looks good', fix ? `${fix} to fix now` : f.length ? 'Worth a look' : 'No problems found', fix ? 'bad' : f.length ? 'warn' : 'good');
      setBadge('Hl', f.length, fix > 0);
      const nw = $('#hlNew'); if (nw) nw.addEventListener('click', async () => { if (!confirm('Start a new comparison from how this Mac is now? The list of what was done is cleared.')) return; health.job = await B.jobNew(); paintHealth(health); });
  }
  const recheck = async (parts) => { if (!health) return checkHealth(); paintHealth(await B.recheck(parts)); };
  $('#hlRun').addEventListener('click', checkHealth);
  $('#hlSave').addEventListener('click', async () => { try { toast('Saved ' + (await B.report())); } catch (e) { toast(e.message); } });

  /* ── repairs ── */
  let repairsShown = false;
  async function loadRepairs() {
    repairsShown = true;
    const list = await B.repairs();
    $('#rpList').innerHTML = list.map((r) => `<div class="glass wb-act" data-id="${r.id}"><div class="badgeico">${icon(r.icon)}</div><div class="grow"><b>${esc(r.name)}</b><div class="muted small">${esc(r.desc)}</div><div class="res small" hidden></div></div><button class="btn sm">${r.steps ? 'Show steps' : 'Run'}</button></div>`).join('');
    $$('#rpList .wb-act').forEach((el) => $('button', el).addEventListener('click', async () => {
      const r = list.find((x) => x.id === el.dataset.id), res = $('.res', el);
      if (r.ask && !confirm(r.ask)) return;
      if (r.steps) { if (!res.hidden) { res.hidden = true; $('button', el).textContent = 'Show steps'; return; } const o = await B.repair(r.id); res.hidden = false; res.className = 'res'; res.innerHTML = `<ol class="gd-how">${o.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`; $('button', el).textContent = 'Hide steps'; return; }
      $$('#rpList button').forEach((b) => (b.disabled = true)); $('button', el).textContent = 'Running…';
      res.hidden = false; res.className = 'res small muted'; res.textContent = 'Working…';
      const off = B.onProgress((l) => (res.textContent = l));
      try { const o = await B.repair(r.id); res.className = 'res small ' + (o.ok ? 'good' : 'warn'); res.innerHTML = esc(o.msg) + (o.output ? `<pre class="notes">${esc(o.output)}</pre>` : ''); }
      catch (e) { res.className = 'res small bad'; res.textContent = e.message; }
      off(); $$('#rpList button').forEach((b) => (b.disabled = false)); $('button', el).textContent = 'Run';
    }));
  }

  /* ── backup ── */
  let who = null, tgt = null, copying = false;
  const bkReady = () => { $('#bkGo').disabled = !tgt || copying; };
  async function loadBackup() { if (who) return; try { who = await B.user(); $('#bkUser').textContent = who.name; $('#bkOthers').textContent = who.others.length ? `Also has an account here: ${who.others.join(', ')}. macOS keeps their files private, so sign in as each person and run this again.` : ''; } catch (e) { toast(e.message); } }
  $('#bkPick').addEventListener('click', async () => { try { const r = await B.target(); if (r) { tgt = r; $('#bkDir').textContent = r.dir + (r.free != null ? ` · ${fmtBytes(r.free)} free` : ''); bkReady(); } } catch (e) { toast(e.message); } });
  $('#bkGo').addEventListener('click', async () => {
    const out = $('#bkRes'), p = $('#bkProg'); copying = true; busy($('#bkGo'), true); $('#bkPick').disabled = true;
    out.className = 'muted'; out.textContent = 'Measuring… macOS may ask to allow each folder.';
    try {
      const m = await B.measure();
      if (m.blocked.length) throw new Error(`macOS blocked ${m.blocked.join(', ')}. Allow Mac Workbench under Privacy & Security > Files and Folders, then try again.`);
      if (tgt.free != null && m.size >= tgt.free) throw new Error(`Needs ${fmtBytes(m.size)}, but only ${fmtBytes(tgt.free)} is free.`);
      if (!confirm(`Copy ${plural(m.files, 'file')} (${fmtBytes(m.size)}) from ${who.name} to ${tgt.dir}?${m.cloud ? `\n\n${plural(m.cloud, 'file')} may only be in iCloud. They download first, so this needs internet and room on this Mac.` : ''}`)) { out.textContent = ''; return; }
      out.textContent = '';
      const off = B.onCopy((x) => { bar(p, true, `Copying ${x.name}…`); $('.fill', p).style.width = `${(x.index / x.total) * 100}%`; $('.nums', p).textContent = `${x.index + 1} of ${x.total} folders`; });
      let r; try { r = await B.backup(); } finally { off(); bar(p, false); }
      out.className = r.bad.length ? 'bad' : 'good';
      out.innerHTML = `${r.bad.length ? `Some files did NOT copy from: ${esc(r.bad.join(', '))}. Don't erase this Mac yet.${r.why.length ? `<pre class="notes">${esc(r.why.join('\n'))}</pre>` : ''}` : `Copied ${plural(r.files, 'file')} (${fmtBytes(r.size)}). Open the copy and check a few files.`} <a id="bkOpen">Open the copy</a>`;
      $('#bkOpen').addEventListener('click', () => B.reveal(r.dest));
    } catch (e) { out.className = 'bad'; out.textContent = e.message; } finally { copying = false; busy($('#bkGo'), false); $('#bkPick').disabled = false; bkReady(); }
  });

  /* ── put files back ── */
  let packs = [], plan = null;
  const day = (t) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }), volume = (p) => (p.match(/^\/Volumes\/([^/]+)/) || ['', 'this Mac'])[1];
  async function findPacks(pick) {
    const b = pick ? $('#pbPick') : $('#pbFind'); busy(b, true); if (!pick) $('#pbBox').innerHTML = loading('Looking on every drive… macOS may ask to allow it.');
    try { packs = await B.backups(!!pick); await loadBackup(); paintPacks(); } catch (e) { if (pick) toast(e.message); else $('#pbBox').innerHTML = errBox(e.message); } busy(b, false);
  }
  function paintPacks() {
    if (!packs.length) { $('#pbBox').innerHTML = '<p class="muted small">No backups found. Plug in the drive that has the Mac-Backup folder, then try again. In a folder of its own? Choose Look elsewhere.</p>'; return; }
    $('#pbBox').innerHTML = `<div class="wb-form"><span>Backup</span><select id="pbSel">${packs.map((p, i) => `<option value="${i}">${esc(p.label)}, ${esc(day(p.at))} (${esc(volume(p.dir))})</option>`).join('')}</select></div>
      <div class="wb-form"><span>Give to</span><b>${esc(who ? who.name : '')}</b><span class="muted small">For someone else, sign in as them first.</span></div><div id="pbPlan"></div>`;
    $('#pbSel').addEventListener('change', lookPack); window.WB.enhanceSelect($('#pbSel')); lookPack();
  }
  async function lookPack() {
    const { dir } = packs[$('#pbSel').value], box = $('#pbPlan'); plan = null; box.innerHTML = loading('Comparing with this Mac…');
    const still = () => $('#pbPlan') === box && packs[$('#pbSel').value].dir === dir; let rows; try { rows = await B.putLook(dir); } catch (e) { if (still()) box.innerHTML = errBox(e.message); return; } if (!still()) return;
    plan = { dir, rows };
    box.innerHTML = rows.map((x) => `<label class="wb-pick"><input type="checkbox" value="${esc(x.name)}" ${x.pieces ? 'checked' : 'disabled'}><span class="grow">${esc(x.name)}<span class="muted small wb-desc">${
      x.fresh ? `${plural(x.fresh, 'file')} (${fmtBytes(x.size)}) to put back` : x.pieces ? 'Only empty folders to put back' : 'Nothing to put back'}${x.same ? `, ${x.same.toLocaleString()} already here` : ''}${x.other ? `, ${x.other.toLocaleString()} different on this Mac and left alone` : ''}${x.beside.length ? `. This Mac already has a photo library, so the old one goes next to it as "${esc(x.beside[0])}"` : ''}${x.unread ? `. ${plural(x.unread, 'item')} couldn't be read` : ''}</span></span></label>`).join('')
      + '<div class="wb-form"><button class="btn primary" id="pbGo">Put files back</button><span id="pbRes" class="muted"></span></div>';
    const ready = () => { $('#pbGo').disabled = !$$('#pbPlan input:checked').length; }; $$('#pbPlan input').forEach((i) => i.addEventListener('change', ready)); ready();
    $('#pbGo').addEventListener('click', putBack);
  }
  async function putBack() {
    const { dir, rows } = plan, names = $$('#pbPlan input:checked').map((i) => i.value), L = rows.filter((x) => names.includes(x.name)), out = $('#pbRes'), p = $('#pbProg');
    if (!confirm(`Put ${plural(L.reduce((a, x) => a + x.fresh, 0), 'file')} (${fmtBytes(L.reduce((a, x) => a + x.size, 0))}) back into ${who ? who.name : 'this person'}'s folders? Nothing on this Mac is replaced.`)) return;
    const lock = (on) => { $$('#pbBox select, #pbBox .dd, #pbPlan input, #pbFind, #pbPick').forEach((x) => (x.disabled = on)); busy($('#pbGo'), on); }; lock(true); out.textContent = '';
    const off = B.onCopy((x) => { bar(p, true, `Copying ${x.name}…`); $('.fill', p).style.width = `${((x.index + Math.min(1, x.part || 0)) / x.total) * 100}%`; $('.nums', p).textContent = `${x.index + 1} of ${plural(x.total, 'folder')}`; });
    let done = [];
    try {
      const r = await B.putBack(dir, names); done = names.filter((n) => !r.bad.includes(n)); out.className = r.bad.length ? 'bad' : 'good';
      out.innerHTML = `Put back ${plural(r.files, 'file')} (${fmtBytes(r.size)}).${r.other ? ` ${plural(r.other, 'file')} already on this Mac with the same name but different contents, such as ${esc(r.names[0])}, left as they were. The backup still has its copies.` : ''}${r.beside.length ? ` To see the old photos, hold Option while opening Photos and pick "${esc(r.beside[0])}".` : ''}${r.bad.length ? ` Some did NOT copy to: ${esc(r.bad.join(', '))}. Keep the backup and try again.${r.why.length ? `<pre class="notes">${esc(r.why.join('\n'))}</pre>` : ''}` : ' Keep the backup until the owner has checked.'}`;
    } catch (e) { out.className = 'bad'; out.textContent = e.message; } finally { off(); bar(p, false); lock(false); $$('#pbPlan input').forEach((i) => { const x = rows.find((y) => y.name === i.value); if (!x.pieces || done.includes(x.name)) { i.checked = false; i.disabled = true; } }); $('#pbGo').disabled = !$$('#pbPlan input:checked').length; }
  }
  $('#pbFind').addEventListener('click', () => findPacks()); $('#pbPick').addEventListener('click', () => findPacks(true));

  /* ── tools ── */
  let tools = null;
  async function loadTools() {
    try {
      tools = await B.tools(); const mine = await B.mine();
      $('#tlList').innerHTML = group(tools).map(([g, L]) => `<div class="glass card"><h3 class="wb-h">${esc(g)}</h3>${L.map((t) => `<div class="wb-row"><div class="grow"><b>${esc(t.name)}</b><div class="muted small">${esc(t.use)}</div></div>${
        t.files.length ? t.files.map((f) => `<button class="btn sm" data-t="${esc(t.name)}" data-f="${esc(f)}">${t.kind === 'installer' ? 'Install on this Mac' : 'Open'}</button>`).join('') : ''}<button class="btn sm ghost" data-how="${esc(t.name)}">How to</button><button class="btn sm ghost" data-g="${esc(t.name)}">${icon('down')}${t.files.length ? 'Update' : 'Download'}</button></div>`).join('')}</div>`).join('')
        + `<div class="glass card"><h3 class="wb-h">Your own apps</h3>${mine.length ? mine.map((m) => `<div class="wb-row"><span class="grow">${esc(m)}</span><button class="btn sm" data-m="${esc(m)}">Open</button></div>`).join('') : '<div class="wb-row muted">Put programs in the My Apps folder and they appear here.</div>'}<div class="wb-row"><span class="grow"></span><button class="btn sm ghost" id="tlMine">${icon('folder')}Open My Apps folder</button></div></div>`;
      const missing = tools.filter((t) => !t.files.length).length;
      $('#tlSub').textContent = missing ? `${missing} of ${tools.length} not downloaded yet. Get them on your own Mac first.` : 'All downloaded';
      $$('#tlList [data-f]').forEach((b) => b.addEventListener('click', async () => {
        const t = tools.find((x) => x.name === b.dataset.t);
        if (t.kind === 'installer' && !confirm(`${t.name} installs on this Mac. Remove it from Installed apps when you're done. Continue?`)) return;
        try { await B.toolOpen(t.name); } catch (e) { toast(e.message); }
      }));
      $$('#tlList [data-g]').forEach((b) => b.addEventListener('click', () => getTools([b.dataset.g])));
      $$('#tlList [data-how]').forEach((b) => b.addEventListener('click', () => window.WB.howTo(b.dataset.how)));
      $$('#tlList [data-m]').forEach((b) => b.addEventListener('click', () => B.mineOpen(b.dataset.m).catch((e) => toast(e.message))));
      $('#tlMine').addEventListener('click', () => B.folder('My Apps'));
    } catch (e) { $('#tlList').innerHTML = `<div class="glass card">${errBox(e.message)}</div>`; }
  }
  async function getTools(names) {
    if (!confirm(`Download ${names.length === 1 ? names[0] : names.length + ' tools'} from their official sources?`)) return;
    const p = $('#tlProg'); bar(p, true, 'Starting…'); busy($('#tlAll'), true); $$('#tlList button').forEach((b) => (b.disabled = true));
    const off = B.onProgress((l) => bar(p, true, l));
    try { const r = await B.toolsGet(names), bad = r.filter((x) => !x.ok);
      if (r.length === 1 && bad.length && bad[0].page) { if (confirm(`${bad[0].name}'s website only allows downloads in a web browser. Open the website?\n\nAfter downloading, put the app in the My Apps folder and it appears at the bottom of this page.`)) hk.open(bad[0].page); }
      else toast(bad.length ? `Didn't download: ${bad.map((x) => `${x.name} (${x.error})`).join('; ')}. Earlier copies were kept.` : `${plural(r.length, 'tool')} ready`); } catch (e) { toast(e.message); }
    off(); bar(p, false); busy($('#tlAll'), false); loadTools();
  }
  $('#tlAll').addEventListener('click', () => tools && getTools(tools.map((t) => t.name)));
  $$('[data-url]').forEach((b) => b.addEventListener('click', () => hk.open(b.dataset.url)));

  /* ── macOS installers ── */
  const paintHave = (L) => { $('#mcHave').textContent = L.length ? `In Applications: ${L.map((x) => x.name).join(', ')}` : 'Full installer'; };
  $('#mcFind').addEventListener('click', async () => {
    const b = $('#mcFind'); busy(b, true); $('#mcState').textContent = 'Asking Apple…';
    try {
      const r = await B.macosList(); paintHave(r.have); if (!r.list.length) throw new Error("Apple didn't list any installers for this Mac.");
      $('#mcPick').innerHTML = r.list.map((x) => `<option value="${esc(x.version)}">${esc(x.title)} ${esc(x.version)} (${fmtBytes(x.size)})</option>`).join('');
      $('#mcGet').classList.remove('hidden'); $('#mcPickBox').classList.remove('hidden'); b.classList.add('hidden'); $('#mcState').textContent = 'These run on this Mac. Use Mist for other versions.';
    } catch (e) { $('#mcState').textContent = e.message; }
    busy(b, false);
  });
  $('#mcGet').addEventListener('click', async () => {
    const v = $('#mcPick').value, b = $('#mcGet'); if (!confirm(`Download the full macOS ${v} installer from Apple? It goes in Applications and doesn't start by itself.`)) return;
    busy(b, true); $('#mcState').textContent = 'Downloading… this can take an hour.'; const off = B.onMacos((l) => { $('#mcState').textContent = l; });
    try { paintHave(await B.macosGet(v)); $('#mcState').textContent = 'Saved in Applications.'; } catch (e) { $('#mcState').textContent = e.message; }
    off(); busy(b, false);
  });

  /* ── new Mac setup ── */
  let apps = null; const pick = new Set();
  const BASIC = ['firefox', 'libreoffice', 'vlc', 'keka'];
  const paintPick = () => { $$('#suList input').forEach((c) => (c.checked = pick.has(c.value))); $('#suGo').disabled = $('#suSave').disabled = !pick.size; $('#suCount').textContent = pick.size ? `${pick.size} picked` : ''; };
  const savedTag = (a) => `<span class="badge" title="${esc(a.saved.version)} · ${fmtBytes(a.saved.size)}">Saved</span>`;
  const paintSaved = () => { const S = apps.filter((a) => a.saved); $('#suSub').textContent = S.length ? `${S.length} of ${apps.length} saved for offline · ${fmtBytes(S.reduce((n, a) => n + a.saved.size, 0))}` : 'Install the usual apps in one go'; };
  async function loadSetup() {
    if (apps) return; apps = await B.apps(); paintSaved();
    $('#suList').innerHTML = group(apps).map(([g, L]) => `<div class="glass card"><h3 class="wb-h">${esc(g)}</h3>${L.map((a) => `<label class="wb-pick"><input type="checkbox" value="${esc(a.id)}"><span class="grow">${esc(a.name)}<span class="muted small wb-desc">${esc(a.desc)}</span></span><span class="res small" data-r="${esc(a.id)}">${a.saved ? savedTag(a) : ""}</span></label>`).join('')}</div>`).join('');
    $$('#suList input').forEach((c) => c.addEventListener('change', () => { c.checked ? pick.add(c.value) : pick.delete(c.value); paintPick(); }));
  }
  $('#suBasic').addEventListener('click', () => { pick.clear(); BASIC.forEach((x) => pick.add(x)); paintPick(); });
  $('#suNone').addEventListener('click', () => { pick.clear(); paintPick(); });
  $('#suAll').addEventListener('click', () => { (apps || []).forEach((a) => pick.add(a.id)); paintPick(); });
  $('#suSave').addEventListener('click', async () => {
    if (!confirm(`Save installers for ${plural(pick.size, 'app')} on this drive? All of them together can take a few GB.`)) return;
    const p = $('#suProg'); $('#suLbl').textContent = 'Saving installers'; busy($('#suSave'), true); $('#suGo').disabled = true; bar(p, true, 'Starting…');
    const off = B.onInstall((x) => { bar(p, true, `${x.name}: ${x.line}`); $('.fill', p).style.width = `${(x.index / x.total) * 100}%`; $('.nums', p).textContent = `${x.index + 1} of ${x.total}`; });
    try {
      const r = await B.appsSave([...pick]); apps = await B.apps(); paintSaved();
      r.forEach((x) => { const el = $(`[data-r="${CSS.escape(x.id)}"]`), a = apps.find((y) => y.id === x.id); el.className = 'res small ' + (x.ok ? '' : 'bad'); el.title = x.ok ? '' : x.error; if (x.ok && a.saved) el.innerHTML = savedTag(a); else el.textContent = 'Not saved'; });
      const bad = r.filter((x) => !x.ok).length; toast(bad ? `${bad} didn't save. Hover over "Not saved" to see why.` : `${plural(r.length, 'installer')} saved for offline`);
    } catch (e) { toast(e.message); }
    off(); bar(p, false); busy($('#suSave'), false); paintPick();
  });
  $('#suGo').addEventListener('click', async () => {
    if (!confirm(`Install ${plural(pick.size, 'app')}?`)) return;
    const p = $('#suProg'); $('#suLbl').textContent = 'Installing apps'; busy($('#suGo'), true); $('#suSave').disabled = true; bar(p, true, 'Starting…');
    const off = B.onInstall((x) => { bar(p, true, `${x.name}: ${x.line}`); $('.fill', p).style.width = `${(x.index / x.total) * 100}%`; $('.nums', p).textContent = `${x.index + 1} of ${x.total}`; });
    try {
      const r = await B.install([...pick]);
      r.forEach((x) => { const el = $(`[data-r="${CSS.escape(x.id)}"]`); el.className = 'res small ' + (x.ok ? 'good' : 'bad'); el.textContent = x.already ? 'Already installed' : x.ok ? (x.offline ? 'Installed (saved copy)' : 'Installed') : 'Failed'; el.title = x.ok ? '' : x.error; if (x.ok) pick.delete(x.id); });
      const bad = r.filter((x) => !x.ok).length; toast(bad ? `${bad} didn't install. Hover over "Failed" to see why.` : 'All installed');
    } catch (e) { toast(e.message); }
    off(); bar(p, false); busy($('#suGo'), false); paintPick();
  });
  /* ── everything saved with the app ── */
  let drBusy = false;
  async function paintDrive() {
    try {
      const s = await B.driveState(); $('#drMine').checked = s.mine; if (drBusy) return s;
      $('#drGo').disabled = !s.count;
      setTile('Dr', s.count ? `${s.count} saved` : 'None yet', !s.count ? 'Download them in Tools and New Mac setup' : s.at ? `Checked ${new Date(s.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${s.mine ? ' · updates by itself here' : ''}` : 'Not checked for updates yet');
      return s;
    } catch { return null; }
  }
  B.onDrive((x) => {
    if (x.phase === 'done') { drBusy = false; $('#drGo').textContent = 'Update all'; tools = null; apps = null; paintDrive(); toast(x.stopped ? 'Stopped. Anything not finished kept its earlier copy.' : x.failed.length ? `${x.updated.length} updated. Kept the earlier copy of: ${x.failed.join('; ')}` : x.updated.length ? `Updated ${x.updated.join(', ')}` : `Everything saved is up to date${x.unknown ? `, except ${x.unknown} that couldn't be checked` : ''}`); if ($('#v-tools').classList.contains('on')) loadTools(); if ($('#v-setup').classList.contains('on')) loadSetup(); return; }
    drBusy = true; $('#drGo').textContent = 'Stop'; $('#drGo').disabled = false;
    setTile('Dr', `${x.index + 1} of ${x.total}`, `Updating ${x.name}`);
  });
  $('#drGo').addEventListener('click', async () => {
    if (drBusy) { $('#drGo').disabled = true; setTile('Dr', 'Stopping…', 'Finishing the current file'); return B.driveStop(); }
    const s = await paintDrive(); if (!s) return;
    if (!s.mine && !confirm(`Check ${plural(s.count, 'saved tool')} and installer copies for updates? This can download a few GB on this Mac's internet.`)) return;
    drBusy = true; $('#drGo').textContent = 'Stop'; setTile('Dr', '…', 'Starting…');
    try { await B.driveUpdate(); if (!s.mine && !s.asked) { await B.driveMine(confirm('Is this your own Mac? If so, the app can do this by itself when you open it here, at most once a day.')); } } catch (e) { drBusy = false; $('#drGo').textContent = 'Update all'; toast(e.message); }
    paintDrive();
  });
  $('#drMine').addEventListener('change', async (e) => { await B.driveMine(e.target.checked); paintDrive(); });
  paintDrive();

  window.WB.checkHealth = checkHealth; window.WB.recheck = recheck;
  window.WB.onShow = (v) => {
    if (v === 'overview') paintDrive();
    if (v === 'repair' && !repairsShown) loadRepairs();
    if (v === 'backup') loadBackup();
    if (v === 'tools' && !tools) loadTools();
    if (v === 'setup') loadSetup();
  };
})();
