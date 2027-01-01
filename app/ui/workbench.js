/* PC Workbench — health, repairs, backup, tools, new PC setup and graphics drivers */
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
    $('#hlBox').innerHTML = loading('Checking this PC… about a minute.');
    const off = B.onCheck((l) => { const e = $('#hlBox .loading'); if (e) e.lastChild.textContent = l; });
    try {
      paintHealth(await B.health());
    } catch (e) { $('#hlBox').innerHTML = `<div class="glass card">${errBox(e.message)}</div>`; setTile('Hl', 'Error', e.message.slice(0, 80), 'bad'); }
    off(); busy(btn, false); healthBusy = false;
  }
  const changes = (j) => { const R = j && j.rows ? j.rows : [], moved = R.filter((r) => r.before !== r.after); if (!moved.length && !(j && j.log.length)) return '';
    return `<div class="glass card"><h3 class="wb-h">Before and after <span class="muted small">since ${esc(new Date(j.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span></h3>${moved.length ? `<table class="tbl"><tbody>${moved.map((r) => `<tr><td class="pub wb-k">${esc(r.what)}</td><td>${esc(r.before)} → <b class="${r.good === true ? 'good' : r.good === false ? 'bad' : ''}">${esc(r.after)}</b></td></tr>`).join('')}</tbody></table>` : ''}${j.log.length ? `<div class="wb-row"><ul class="wb-log">${j.log.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul></div>` : ''}<div class="wb-row"><span class="grow muted small">Included in the saved report.</span><button class="btn sm ghost" id="hlNew">Start a new comparison</button></div></div>`; };
  function paintHealth(r) {
      health = r; if (window.WB.onHealth) window.WB.onHealth(health.raw);
      window.WB.findings = health.findings;
      const f = health.findings, fix = f.filter((x) => x.level === 'fix').length;
      $('#hlBox').innerHTML = `<div class="glass card wb-find">${f.length ? f.map((x) => `<div class="wb-row"><span class="badge ${x.level === 'fix' ? 'bad' : 'warn'}">${x.level === 'fix' ? 'Fix' : 'Check'}</span><span class="grow">${esc(x.text)}</span>${x.go ? `<button class="btn sm" data-goto="${x.go}">Open page</button>` : ''}</div>`).join('')
        : `<div class="empty">${icon('check')}<div class="big">No problems found</div><div>In the items checked.</div></div>`}${health.unread.length ? `<div class="wb-row muted small">Couldn't read: ${esc(health.unread.join(', '))}</div>` : ''}</div>${changes(health.job)}${
        health.tables.map((t) => `<div class="glass card"><h3 class="wb-h">${esc(t.title)}</h3><table class="tbl"><tbody>${t.rows.map((r) => `<tr><td class="pub wb-k">${esc(r[0])}</td><td>${esc(r[1] || '—')}</td></tr>`).join('')}</tbody></table></div>`).join('')}`;
      $$('#hlBox [data-goto]').forEach((b) => b.addEventListener('click', () => show(b.dataset.goto)));
      $('#hlSave').disabled = false;
      setTile('Hl', f.length ? plural(f.length, 'item') : 'Looks good', fix ? `${fix} to fix now` : f.length ? 'Worth a look' : 'No problems found', fix ? 'bad' : f.length ? 'warn' : 'good');
      setBadge('Hl', f.length, fix > 0);
      const nw = $('#hlNew'); if (nw) nw.addEventListener('click', async () => { if (!confirm('Start a new comparison from how this PC is now? The list on this page starts over. Home > Activity keeps everything.')) return; health.job = await B.jobNew(); paintHealth(health); });
  }
  const recheck = async (parts) => { if (!health) return checkHealth(); paintHealth(await B.recheck(parts)); };
  $('#hlRun').addEventListener('click', checkHealth);
  $('#hlSave').addEventListener('click', async () => { if (!(await window.WB.needName())) return; try { toast('Saved ' + (await B.report())); } catch (e) { toast(e.message); } });

  /* ── graphics: NVIDIA + AMD + Intel ── */
  async function checkGpu() {
    const btn = $('#nvCheck'); busy(btn, true);
    $('#nvBox').innerHTML = `<div class="glass">${loading('Checking graphics drivers…')}</div>`;
    setTile('Nv', '…', 'Checking…');
    const [nv, other] = await Promise.allSettled([hk.nv.check(), B.gpu()]);
    const cards = [], errs = [];
    if (nv.status === 'fulfilled') { if (nv.value.found) { const r = nv.value; cards.push({ vendor: 'NVIDIA', gpu: r.gpu, installed: r.installed, latest: r.latest, newer: r.newer, error: r.error, sub: r.latest ? `${r.date} · ${r.size}` : '', url: r.url, details: r.details, page: 'https://www.nvidia.com/en-us/drivers/' }); } }
    else errs.push(nv.reason.message);
    let laptop = false;
    if (other.status === 'fulfilled') { cards.push(...other.value.cards); laptop = other.value.notebook; } else errs.push(other.reason.message);
    renderGpu(cards, laptop, errs);
    const newer = cards.filter((c) => c.newer), bad = cards.filter((c) => c.error || (!c.newer && c.newer !== false));
    setBadge('Nv', newer.length);
    window.WB.gpu = { newer: newer.map((c) => c.vendor), cards, laptop, unsure: errs.length > 0 || bad.length > 0 };
    if (errs.length && !cards.length) setTile('Nv', 'Error', errs[0].slice(0, 80), 'bad');
    else if (!cards.length) setTile('Nv', 'None found', 'No NVIDIA, AMD or Intel graphics');
    else if (newer.length) setTile('Nv', plural(newer.length, 'update'), newer.map((c) => `${c.vendor} ${c.latest}`).join(', '), 'warn');
    else if (bad.length) setTile('Nv', 'Check page', bad.map((c) => c.vendor).join(', ') + " couldn't be compared", 'warn');
    else setTile('Nv', 'Up to date', cards.map((c) => c.vendor).join(', '), 'good');
    busy(btn, false);
  }
  function renderGpu(cards, laptop, errs) {
    const oem = laptop && cards.some((c) => c.vendor !== 'NVIDIA');
    $('#nvBox').innerHTML = (oem ? `<div class="glass banner"><span class="grow">On a laptop, try the PC maker's own driver first. The general AMD and Intel drivers replace the maker's version.</span></div>` : '')
      + errs.map((e) => `<div class="glass banner warn"><span class="grow">${esc(e)}</span></div>`).join('')
      + (cards.length ? cards.map((c, i) => `<div class="glass"><div class="gpu">
        <div class="name"><div class="logo v-${c.vendor.toLowerCase()}">${icon('gpu')}</div><div><h2>${esc(c.gpu)}</h2><div class="muted small">${esc(c.vendor)}${c.line ? ' · ' + esc(c.line) : ''}${c.newer ? ' · a newer driver is out' : c.newer === false ? ' · up to date' : ''}</div></div></div>
        <div class="ver-box"><div class="k">Installed</div><div class="v">${esc(c.installed || c.wddm || '?')}</div></div>
        <div class="ver-box ${c.newer ? 'new' : ''}"><div class="k">Latest</div><div class="v">${esc(c.latest || '—')}</div><div class="muted small">${esc(c.sub || c.source || '')}</div></div>
        <div class="acts">${c.error || c.note ? `<div class="wb-note ${c.error ? 'warn' : 'muted'}">${esc(c.error || c.note)}</div>` : ''}
          ${c.url && c.latest ? `<button class="btn ${c.newer ? 'primary' : ''}" data-get="${i}">${icon('down')}${c.newer ? 'Download &amp; install' : 'Reinstall'} ${esc(c.latest)}</button>` : ''}
          <button class="btn ${c.vendor === 'AMD' && c.newer ? 'primary' : 'ghost'}" data-page="${i}">${icon('ext')}${c.vendor}'s driver page</button>
          ${c.details ? `<button class="btn ghost" data-notes="${i}">${icon('ext')}Release notes</button>` : ''}</div></div></div>`).join('')
        : errs.length ? '' : '<div class="glass"><div class="empty"><div class="big">No NVIDIA, AMD or Intel graphics found</div></div></div>');
    $$('#nvBox [data-page]').forEach((b) => b.addEventListener('click', () => hk.open(cards[+b.dataset.page].page)));
    $$('#nvBox [data-notes]').forEach((b) => b.addEventListener('click', () => hk.open(cards[+b.dataset.notes].details)));
    $$('#nvBox [data-get]').forEach((b) => b.addEventListener('click', async () => {
      const c = cards[+b.dataset.get], prog = $('#nvProg'); busy(b, true); prog.classList.remove('hidden'); window.WB.job('gpu', { label: `Downloading the ${c.vendor} driver`, view: 'nv' });
      const off = hk.nv.onProgress(({ got, total }) => { window.WB.job('gpu', { pct: total ? (got / total) * 100 : null }); $('.fill', prog).style.width = total ? `${(got / total) * 100}%` : '20%'; $('.nums', prog).textContent = `${fmtBytes(got)}${total ? ' of ' + fmtBytes(total) : ''}`; });
      try { await (c.vendor === 'NVIDIA' ? hk.nv.download(c.url, c.latest) : B.intelGet(c.url, c.latest)); toast(`${c.vendor}'s installer is open. Follow its steps to finish.`); } catch (e) { toast('Download failed: ' + e.message); }
      window.WB.jobEnd('gpu'); off(); busy(b, false); prog.classList.add('hidden');
    }));
  }
  $('#nvCheck').addEventListener('click', checkGpu);

  /* ── repairs ── */
  let repairsShown = false;
  async function loadRepairs() {
    repairsShown = true;
    const list = await B.repairs();
    $('#rpList').innerHTML = list.map((r) => `<div class="glass wb-act" data-id="${r.id}"><div class="badgeico">${icon(r.icon)}</div><div class="grow"><b>${esc(r.name)}</b><div class="muted small">${esc(r.desc)}</div><div class="res small" hidden></div></div><button class="btn sm">Run</button></div>`).join('');
    $$('#rpList .wb-act').forEach((el) => $('button', el).addEventListener('click', async () => {
      const r = list.find((x) => x.id === el.dataset.id), res = $('.res', el);
      if (r.ask && !confirm(r.ask)) return; if (r.id === 'battery' && !(await window.WB.needName())) return;
      $$('#rpList button').forEach((b) => (b.disabled = true)); $('button', el).textContent = 'Running…';
      res.hidden = false; res.className = 'res small muted'; res.textContent = 'Working…';
      const off = B.onRepair((l) => (res.textContent = l)); let end = null; window.WB.job('repair', { label: r.name, view: 'repair' });
      try { const o = await B.repair(r.id); end = { ok: o.ok, text: `${r.name}: ${o.msg}` }; res.className = 'res small ' + (o.ok ? 'good' : 'warn'); res.innerHTML = esc(o.msg) + (o.output ? `<pre class="notes">${esc(o.output)}</pre>` : ''); }
      catch (e) { end = { ok: false, text: `${r.name}: ${e.message}` }; res.className = 'res small bad'; res.textContent = e.message; }
      window.WB.jobEnd('repair', end); off(); $$('#rpList button').forEach((b) => (b.disabled = false)); $('button', el).textContent = 'Run';
    }));
  }

  /* ── backup ── */
  let users = null, asking = null, tgt = null, seen = null, extras = new Set();
  const bkReady = () => { $('#bkGo').disabled = !(tgt && $('#bkUser').value && seen); };
  const letter = (p) => String(p).slice(0, 2).toUpperCase();
  // one look at a time, so a second one can't undo the choice of person
  const loadBackup = () => (users ? Promise.resolve() : (asking ||= loadUsers().finally(() => (asking = null))));
  async function loadUsers() { $('#bkLook').innerHTML = loading('Looking for people on this PC…'); try { users = await B.users(); const opts = users.map((u) => `<option value="${esc(u)}">${esc(u)}</option>`).join(''); $('#bkUser').innerHTML = opts; lookBackup(); } catch (e) { $('#bkLook').innerHTML = errBox(e.message); } }
  // what will be copied for this person, what else is on the PC, and what to check by hand
  async function lookBackup() {
    const u = $('#bkUser').value; if (!u) return; seen = null; extras = new Set(); bkReady(); $('#bkLook').innerHTML = loading('Looking for their folders…');
    try { const r = await B.look(u); if ($('#bkUser').value !== u) return; seen = r; paintLook(); } catch (e) { if ($('#bkUser').value === u) $('#bkLook').innerHTML = errBox(e.message); } bkReady();
  }
  function paintLook() {
    const same = (p) => tgt && letter(p) === letter(tgt.dir), moved = seen.folders.filter((f) => f.moved);
    const warn = [...moved.filter((f) => same(f.path)).map((f) => `${f.name} is already on ${letter(f.path)} (${f.path}), so it won't be copied there. Pick a different drive to include it.`), ...seen.away.map((f) => `${f.name} was moved to ${f.path}, which can't be opened now. Connect that drive, then choose this person again.`), ...seen.notes];
    $('#bkLook').innerHTML = `<p class="small"><b>Will be copied:</b> ${esc(seen.folders.filter((f) => !same(f.path)).map((f) => (f.moved ? `${f.name} (moved to ${f.path})` : f.name)).join(', ') || 'nothing yet')}</p>${
      seen.extras.length ? `<div class="small"><b>Also found.</b> <span class="muted">Tick what belongs to this person.</span></div>${seen.extras.map((x) => `<label class="wb-pick"><input type="checkbox" value="${esc(x.path)}"${extras.has(x.path) ? ' checked' : ''}><span class="grow small mono">${esc(x.path)}</span></label>`).join('')}` : ''}${
      warn.map((w) => `<div class="wb-form"><span class="badge warn" style="width:auto">Check</span><div class="grow small">${esc(w)}</div></div>`).join('')}`;
    $$('#bkLook input').forEach((i) => i.addEventListener('change', () => (i.checked ? extras.add(i.value) : extras.delete(i.value))));
  }
  $('#bkUser').addEventListener('change', lookBackup);
  $('#bkPick').addEventListener('click', async () => { try { const r = await B.target(); if (r) { tgt = r; $('#bkDir').textContent = r.dir + (r.free != null ? ` · ${fmtBytes(r.free)} free` : ''); if (seen) paintLook(); bkReady(); } } catch (e) { toast(e.message); } });
  $('#bkGo').addEventListener('click', async () => {
    const u = $('#bkUser').value, more = [...extras], out = $('#bkRes'), p = $('#bkProg'); let end = null; busy($('#bkGo'), true); $('#bkPick').disabled = $('#bkUser').disabled = true;
    out.className = 'muted'; out.textContent = 'Measuring…';
    try {
      const m = await B.measure(u, more);
      if (tgt.free != null && m.size >= tgt.free) throw new Error(`Needs ${fmtBytes(m.size)}, but only ${fmtBytes(tgt.free)} is free.`);
      if (!confirm(`Copy ${plural(m.files, 'file')} (${fmtBytes(m.size)}) from ${u} to ${tgt.dir}?`)) { out.textContent = ''; return; }
      out.textContent = ''; window.WB.job('backup', { label: `Copying ${u}'s files`, view: 'backup' });
      const off = B.onCopy((x) => { window.WB.job('backup', { pct: (x.index / x.total) * 100, nums: `${x.index + 1} of ${x.total} folders` }); bar(p, true, `Copying ${x.name}…`); $('.fill', p).style.width = `${(x.index / x.total) * 100}%`; $('.nums', p).textContent = `${x.index + 1} of ${x.total} folders`; });
      let r; try { r = await B.backup(u, more); } finally { off(); bar(p, false); }
      out.className = r.bad.length ? 'bad' : 'good'; end = { ok: !r.bad.length, text: r.bad.length ? `Some of ${u}'s files did NOT copy` : `Copied ${plural(r.files, 'file')} for ${u}` };
      out.innerHTML = `${r.bad.length ? `Some files did NOT copy from: ${esc(r.bad.join(', '))}. Don't wipe this PC yet.` : `Copied ${plural(r.files, 'file')} (${fmtBytes(r.size)}). Open the copy and check a few files.`}${r.left.length ? ` <span class="bad">Not included: ${esc(r.left.map((x) => `${x.name} (${x.path})`).join(', '))}.</span>` : ''} <a id="bkOpen">Open the copy</a>`;
      $('#bkOpen').addEventListener('click', () => B.reveal(r.dest));
    } catch (e) { end = { ok: false, text: `Backup stopped: ${e.message}` }; out.className = 'bad'; out.textContent = e.message; } finally { window.WB.jobEnd('backup', end); busy($('#bkGo'), false); $('#bkPick').disabled = $('#bkUser').disabled = false; bkReady(); }
  });

  /* ── put files back ── */
  let packs = null, plan = null;
  const day = (t) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  async function findPacks(pick) {
    const b = pick ? $('#pbPick') : $('#pbFind'); busy(b, true); if (!pick) $('#pbBox').innerHTML = loading('Looking on every drive…');
    try { packs = await B.backups(!!pick); await loadBackup(); paintPacks(); } catch (e) { if (pick) toast(e.message); else $('#pbBox').innerHTML = errBox(e.message); } busy(b, false);
  }
  function paintPacks() {
    if (!packs.length) { $('#pbBox').innerHTML = '<p class="muted small">No backups found. Plug in the drive that has the PC-Backup folder, then try again. In a folder of its own? Choose Look elsewhere.</p>'; return; }
    $('#pbBox').innerHTML = `<div class="wb-form"><span>Backup</span><select id="pbSel">${packs.map((p, i) => `<option value="${i}">${esc(p.label)}, ${esc(day(p.at))} (${esc(letter(p.dir))})</option>`).join('')}</select></div>
      <div class="wb-form"><span>Give to</span><select id="pbUser">${(users || []).map((u) => `<option value="${esc(u)}">${esc(u)}</option>`).join('')}</select><span class="muted small">Someone missing? Have them sign in to Windows once first.</span></div><div id="pbPlan"></div>`;
    const guess = () => { const u = (users || []).find((x) => x.toLowerCase() === packs[$('#pbSel').value].user.toLowerCase()); if (u) $('#pbUser').value = u; };
    $('#pbSel').addEventListener('change', () => { guess(); lookPack(); }); $('#pbUser').addEventListener('change', lookPack); guess(); lookPack();
    for (const s of [$('#pbSel'), $('#pbUser')]) window.HK_select(s);
  }
  async function lookPack() {
    const dir = packs[$('#pbSel').value].dir, u = $('#pbUser').value, box = $('#pbPlan'); if (!u) return; plan = null; box.innerHTML = loading('Comparing with this PC…');
    const still = () => $('#pbPlan') === box && packs[$('#pbSel').value].dir === dir && $('#pbUser').value === u;
    try { const r = await B.putLook(dir, u); if (!still()) return; plan = { dir, u, rows: r }; } catch (e) { if (still()) box.innerHTML = errBox(e.message); return; }
    box.innerHTML = plan.rows.map((x) => `<label class="wb-pick"><input type="checkbox" value="${esc(x.name)}"${x.fresh && !x.cloud ? ' checked' : ''}${x.fresh ? '' : ' disabled'}><span class="grow"><b>${esc(x.name)}</b> <span class="muted small">to ${esc(x.to)}</span><span class="wb-desc muted small">${
      x.fresh ? `${plural(x.fresh, 'file')} (${fmtBytes(x.size)}) to put back` : 'Nothing to put back'}${x.same ? `, ${x.same.toLocaleString()} already here` : ''}${x.other ? `, ${x.other.toLocaleString()} different on this PC and left alone` : ''}${x.cloud ? '. OneDrive brings its files back by itself once they sign in. Tick this only if they don\'t use it any more.' : ''}</span></span></label>`).join('')
      + '<div class="wb-form"><button class="btn primary" id="pbGo">Put files back</button><span id="pbRes" class="muted"></span></div>';
    const ready = () => { $('#pbGo').disabled = !$$('#pbPlan input:checked').length; }; $$('#pbPlan input').forEach((i) => i.addEventListener('change', ready)); ready();
    $('#pbGo').addEventListener('click', putBack);
  }
  async function putBack() {
    const { dir, u, rows } = plan, names = $$('#pbPlan input:checked').map((i) => i.value), L = rows.filter((x) => names.includes(x.name)), out = $('#pbRes'), p = $('#pbProg'); let end = null;
    if (!confirm(`Put ${plural(L.reduce((a, x) => a + x.fresh, 0), 'file')} (${fmtBytes(L.reduce((a, x) => a + x.size, 0))}) back into ${u}'s folders? Nothing on this PC is replaced.`)) return;
    const lock = (on) => { $$('#pbBox select, #pbPlan input, #pbFind, #pbPick').forEach((x) => (x.disabled = on)); busy($('#pbGo'), on); }; lock(true); out.textContent = '';
    window.WB.job('putback', { label: `Putting ${u}'s files back`, view: 'backup' });
    const off = B.onCopy((x) => { const pct = (x.index / x.total) * 100, nums = `${x.index + 1} of ${plural(x.total, 'folder')}`; window.WB.job('putback', { pct, nums }); bar(p, true, `Copying ${x.name}…`); $('.fill', p).style.width = `${pct}%`; $('.nums', p).textContent = nums; });
    try {
      const r = await B.putBack(dir, u, names); out.className = r.bad.length ? 'bad' : 'good';
      end = { ok: !r.bad.length, text: r.bad.length ? `Some of ${u}'s files were NOT put back` : `Put back ${plural(r.files, 'file')} for ${u}` };
      out.textContent = `Put back ${plural(r.files, 'file')} (${fmtBytes(r.size)}).${r.other ? ` ${plural(r.other, 'file')} already on this PC with the same name but different contents, such as ${r.names[0]}, left as they were. The backup still has its copies.` : ''}${r.bad.length ? ` Some did NOT copy from: ${r.bad.join(', ')}. Keep the backup and try again.` : ' Keep the backup until the owner has checked.'}`;
    } catch (e) { end = { ok: false, text: `Putting files back stopped: ${e.message}` }; out.className = 'bad'; out.textContent = e.message; } finally { off(); bar(p, false); window.WB.jobEnd('putback', end); lock(false); $$('#pbPlan input').forEach((i) => (i.disabled = !rows.find((x) => x.name === i.value).fresh)); }
  }
  $('#pbFind').addEventListener('click', () => findPacks()); $('#pbPick').addEventListener('click', () => findPacks(true));
  $('#blShow').addEventListener('click', async () => {
    const box = $('#blBox');
    if (box.innerHTML) { box.innerHTML = ''; $('#blShow').textContent = 'Show'; return; }
    if (!confirm("Only do this with the owner's permission. The key is shown on screen and isn't saved. Show it?")) return;
    busy($('#blShow'), true);
    try {
      const v = await B.bitlocker();
      box.innerHTML = v.length ? v.map((x) => `<div class="wb-key"><b>${esc(x.drive)}</b> · protection ${x.on ? 'on' : 'off'}${x.keys.length ? x.keys.map((k) => `<div class="muted small">Key ID ${esc(k.id)}</div><div class="mono">${esc(k.key)}</div>`).join('') : '<div class="muted small">No recovery key set up.</div>'}</div>`).join('') : '<div class="muted">No encrypted drives found.</div>';
      $('#blShow').textContent = 'Hide';
    } catch (e) { toast(e.message); }
    busy($('#blShow'), false);
  });

  /* ── Windows activation key ── */
  $('#wkShow').addEventListener('click', async () => {
    const box = $('#wkBox'), b = $('#wkShow');
    if (box.innerHTML) { box.innerHTML = ''; b.textContent = 'Show'; return $('#wkSave').classList.add('hidden'); }
    busy(b, true);
    try {
      const v = await B.winKey();
      box.innerHTML = `<div class="wb-key"><span class="badge ${v.active ? 'good' : v.active === false ? 'warn' : ''}">${v.active ? 'Activated' : v.active === false ? 'Not activated' : 'Activation unknown'}</span> <b>${esc(v.edition)}</b><div class="small wk-adv">${esc(v.advice)}</div></div>${v.keys.map((k) => `<div class="wb-key"><b>${esc(k.name)}</b><div class="mono">${esc(k.key)}</div><div class="muted small">${esc(k.note)}</div></div>`).join('')}`;
      b.textContent = 'Hide'; $('#wkSave').classList.remove('hidden');
    } catch (e) { toast(e.message); }
    busy(b, false);
  });
  $('#wkSave').addEventListener('click', async () => { if (!(await window.WB.needName())) return; try { toast(`Saved on this drive: ${await B.winKeySave()}`); } catch (e) { toast(e.message); } });

  /* ── drive encryption ── */
  let encT = 0, encJob = '';
  const onKeys = () => $('#v-keys').classList.contains('on');
  // decrypting carries on whichever page is open, so it's followed from anywhere
  function encTrack(s) {
    const L = s.drives.filter((d) => d.state === 'working');
    if (L.length) { encJob = L.map((d) => d.drive).join(', '); window.WB.job('enc', { label: `Decrypting ${encJob}`, view: 'keys', pct: 100 - Math.max(...L.map((d) => d.pct)) }); }
    else if (encJob) { const off = s.drives.filter((d) => encJob.split(', ').includes(d.drive)).every((d) => d.state === 'off'); window.WB.jobEnd('enc', off ? { text: `${encJob} is decrypted` } : null); encJob = ''; }
    return L.length > 0;
  }
  const encAgain = (ms) => { encT = setTimeout(() => loadEnc(true), onKeys() ? ms : 30000); };
  const keysHtml = (v) => (v.length ? v.map((x) => `<div class="wb-key"><b>${esc(x.drive)}</b>${x.keys.length ? x.keys.map((k) => `<div class="muted small">Key ID ${esc(k.id)}</div><div class="mono">${esc(k.key)}</div>`).join('') : '<div class="muted small">No recovery key set up.</div>'}</div>`).join('') : '');
  async function loadEnc(quiet) {
    clearTimeout(encT); const box = $('#enBox'); if (!quiet) { busy($('#enCheck'), true); if (!box.innerHTML) box.innerHTML = loading('Checking the drives…'); }
    try {
      const s = await B.encState(), working = encTrack(s), tone = { on: 'warn', working: '', off: 'good', locked: 'bad' }, word = { on: 'On', working: 'Turning off', off: 'Off', locked: 'Locked' };
      box.innerHTML = (s.org ? '<div class="wb-row muted">A work or school manages this PC, so its encryption is their decision.</div>' : '') + (s.drives.map((d) => `<div class="wb-row"><span class="badge ${tone[d.state]}">${word[d.state]}</span><div class="grow"><b>${esc(d.drive)}</b>${d.system ? ' <span class="muted small">Windows drive</span>' : ''}<div class="muted small">${esc(d.text)}</div>${d.state === 'working' ? `<div class="bar"><div class="fill" style="width:${100 - d.pct}%"></div></div>` : ''}</div>${d.state === 'on' && !s.org ? `<button class="btn sm" data-e="${esc(d.drive)}">Turn off…</button>` : ''}</div>`).join('') || '<div class="wb-row muted">No drives that can be encrypted were found.</div>')
        + (working ? '<div class="wb-row muted small">You can use the PC while this runs, and it carries on after a restart. Keep it plugged in.</div>' : '')
        + (s.stop && !s.org ? '<div class="wb-row"><span class="grow muted small">Windows is set not to encrypt this PC by itself.</span><button class="btn sm ghost" id="enAllow">Allow it again</button></div>' : '');
      $$('#enBox [data-e]').forEach((b) => b.addEventListener('click', () => askEnc(s, b.dataset.e)));
      const al = $('#enAllow'); if (al) al.addEventListener('click', async () => { try { await B.encAllow(); toast('Done. Turn encryption on in Windows Settings.'); } catch (e) { toast(e.message); } loadEnc(true); });
      if (working) encAgain(8000);
    } catch (e) { if (quiet) { if (encJob || onKeys()) encAgain(15000); } else box.innerHTML = errBox(e.message); }
    busy($('#enCheck'), false);
  }
  async function askEnc(s, drive) {
    const d = s.drives.find((x) => x.drive === drive), go = $('#encGo'); go.disabled = true; go.textContent = 'Turn off';
    $('#encTitle').textContent = `Turn off encryption on ${drive}?`;
    $('#encBody').innerHTML = `<div class="gd-pick en-why"><div><b>Turn it off for</b><ul><li>A desktop that stays home</li><li>A child's PC with games and schoolwork</li><li>Someone likely to lose the key</li></ul></div><div><b>Keep it on for</b><ul><li>A laptop that leaves the house</li><li>Tax, bank or work files</li><li>Anyone who uses Windows Recall, which needs it</li></ul></div></div>
      <p>With it off, anyone who takes the PC or its drive can read the files without the password.</p>
      <div id="encKeys" class="muted small">Reading the recovery key…</div>${s.ac === false ? '<p class="warn">Plug in the charger first. This can take a few hours.</p>' : ''}
      ${d.system ? '<label class="wb-pick"><input type="checkbox" id="encStop" checked><span class="grow">Stop Windows from encrypting this PC again by itself</span></label>' : ''}<label class="wb-pick"><input type="checkbox" id="encOk"><span class="grow">The owner wants this off, and their files are backed up</span></label>`;
    $('#encOk').addEventListener('change', (e) => { go.disabled = !e.target.checked; }); window.WB.openPanel($('#encModal'));
    go.onclick = async () => {
      const stop = !!($('#encStop') && $('#encStop').checked); go.disabled = true; go.textContent = 'Starting…';
      try { const r = await B.encOff(drive, stop); $('#encModal [data-close]').click(); toast(r.stopped ? `${drive} is decrypting. You can keep using the PC.` : `${drive} is decrypting, but Windows may encrypt it again later.`); loadEnc(true); } catch (e) { toast(e.message); go.disabled = false; go.textContent = 'Turn off'; }
    };
    try { const v = (await B.bitlocker()).filter((x) => x.drive === drive); $('#encKeys').innerHTML = `<div class="small">Write this down first in case you change your mind or something interrupts it. It stops working once the drive is decrypted.</div>${keysHtml(v)}`; } catch { $('#encKeys').textContent = "Couldn't read the recovery key. Make sure the files are backed up."; }
  }
  $('#enCheck').addEventListener('click', () => loadEnc());

  /* ── drivers kept on this drive ── */
  let drv = null, drvBusy = false;
  const when = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  async function drvState() { try { drv = await B.drvState(); } catch { drv = null; } window.WB.drv = drv; paintDrv(); return drv; }
  function paintDrv() {
    const d = drv, el = $('#dkBox'); if (!d) { el.innerHTML = '<div class="wb-row muted">Checking the drivers saved on this drive…</div>'; return; }
    const row = (t, sub, btn) => `<div class="wb-row"><div class="grow"><b>${t}</b><div class="muted small">${sub}</div></div>${btn}</div>`;
    el.innerHTML = (d.missing ? row(`${plural(d.missing, 'device')} without a working driver`, d.fits.length ? `A saved driver may fit: ${esc(d.fits.join(', '))}` : `Nothing saved here fits ${esc(d.none.slice(0, 4).join(', '))}. Unpack a driver into the Drivers folder and check again.`, d.fits.length ? '<button class="btn sm primary" data-d="fix">Install saved drivers</button>' : '<button class="btn sm ghost" data-d="again">Check again</button>') : '')
      + (d.intel && d.wifi ? row("Intel's Wi-Fi installer is on this drive", 'This PC has an Intel network device with no driver. It works without internet.', '<button class="btn sm primary" data-d="run">Open it</button>') : '')
      + row("Save this PC's drivers", d.saved ? `Saved ${when(d.saved.at)}: ${plural(d.saved.count, 'driver')}, ${fmtBytes(d.saved.size)}` : 'Do this before erasing Windows. Wi-Fi and everything else can then be put back without internet.', `<button class="btn sm" data-d="save">${d.saved ? 'Save again' : 'Save'}</button>`)
      + (d.mine ? row('Put saved drivers back', `From ${esc(d.mine.name || d.mine.pc)}, the same model, saved ${when(d.mine.at)}. For a fresh Windows install.`, '<button class="btn sm" data-d="back">Put back</button>') : '')
      + row('Wi-Fi driver for Intel cards', d.wifi ? `Saved: ${esc(d.wifi)}` : 'Covers most Intel Wi-Fi cards. About 65 MB.', `<button class="btn sm ghost" data-d="wifi">${d.wifi ? 'Check for a newer one' : 'Download'}</button>`)
      + `<div class="wb-row"><span class="grow small muted" id="dkMsg">${d.sets.length ? `${plural(d.sets.length, 'PC')} saved on this drive` : ''}</span><button class="btn sm ghost" data-d="folder">Open Drivers folder</button></div>`;
    $$('#dkBox [data-d]').forEach((b) => { b.disabled = drvBusy; b.addEventListener('click', () => drvDo(b.dataset.d)); });
  }
  const after = (r) => (r.left ? `${r.fixed} fixed, ${r.left} still without a driver.` : 'Every device has a driver now.') + (r.restart ? ' Restart to finish.' : '');
  async function drvDo(what) {
    const DO = {
      folder: () => B.folder('Drivers'), again: async () => {}, run: () => B.wifiRun(),
      fix: async () => after(await B.drvFix()),
      save: async () => { const r = await B.drvSave(); return `Saved ${plural(r.count, 'driver')} (${fmtBytes(r.size)})`; },
      back: async () => after(await B.drvBack()),
      wifi: async () => { const r = await B.wifiGet(); return r.already ? `Already the newest (${r.version})` : `Saved Intel Wi-Fi ${r.version}`; },
    };
    if (what === 'back' && !confirm(`Install the drivers saved from ${drv.mine.name || drv.mine.pc} on this PC? Windows skips any that don't fit.`)) return;
    if (what === 'folder') return DO.folder();
    const JOB = { fix: 'Installing saved drivers', back: 'Putting saved drivers back', save: "Saving this PC's drivers", wifi: "Downloading Intel's Wi-Fi driver" }[what]; if (JOB) window.WB.job('drivers', { label: JOB, view: 'drv' });
    drvBusy = true; $$('#dkBox button').forEach((b) => (b.disabled = true)); $('#dkMsg').textContent = 'Working…';
    const off = B.onProgress((l) => { const m = $('#dkMsg'); if (m) m.textContent = l; });
    let msg = '', ok = true; try { msg = await DO[what](); } catch (e) { msg = e.message; ok = false; }
    window.WB.jobEnd('drivers', { ok, text: typeof msg === 'string' ? msg : '' }); off(); drvBusy = false; await drvState(); if (typeof msg === 'string' && msg) { toast(msg); const m = $('#dkMsg'); if (m) m.textContent = msg; }
  }

  /* ── graphics driver won't install ── */
  $('#ddHow').addEventListener('click', () => window.WB.howTo('Display Driver Uninstaller'));
  $('#ddKey').addEventListener('click', () => { show('keys'); window.WB.findOn('#blCard'); });
  $('#ddFind').addEventListener('click', () => { show('tools'); window.WB.findOn('Display Driver Uninstaller'); });
  $('#ddSafe').addEventListener('click', async () => { if (!confirm('Restart into the recovery menu now? Save your work, and have the BitLocker key ready if the drive is encrypted.\n\nThen choose Troubleshoot > Advanced options > Startup Settings > Restart, and press 4 for Safe Mode.')) return; try { await B.repair('recovery'); } catch (e) { toast(e.message); } });

  /* ── tools ── */
  let tools = null; const STICK = window.WBPages.STICK;
  const toolRow = (t) => `<div class="wb-row"><div class="grow"><b>${esc(t.name)}</b><div class="muted small">${esc(t.use)}</div>${t.only ? `<div class="muted small">${esc(t.only)}</div>` : ''}${t.half ? `<div class="muted small">${t.files.length ? 'Can only be opened from this drive for now. Update it to get its installer too.' : 'Can only be installed for now. Update it to also open it from this drive.'}</div>` : ''}</div>${
    t.files.map((f) => `<button class="btn sm" data-t="${esc(t.name)}" data-f="${esc(f)}" title="Runs from this drive, without installing">${t.files.length > 1 ? esc(f.replace(/64?\.exe$|\.exe$/i, '')) : 'Open'}</button>`).join('')}${t.install ? `<button class="btn sm" data-in="${esc(t.name)}">Install on this PC</button>` : ''}<button class="btn sm ghost" data-how="${esc(t.name)}">How to</button><button class="btn sm ghost" data-g="${esc(t.name)}">${icon('down')}${t.files.length || t.install ? 'Update' : 'Download'}</button></div>`;
  const inLists = (q) => $$(q, $('#tlList')).concat($$(q, $('#ubList')));
  async function loadTools() {
    try {
      tools = await B.tools(); const mine = await B.mine();
      $('#ubList').innerHTML = tools.filter((t) => STICK.includes(t.name)).map(toolRow).join('');
      $('#tlList').innerHTML = group(tools.filter((t) => !STICK.includes(t.name))).map(([g, L]) => `<div class="glass card"><h3 class="wb-h">${esc(g)}</h3>${L.map(toolRow).join('')}</div>`).join('')
        + `<div class="glass card"><h3 class="wb-h">Your own apps</h3>${mine.length ? mine.map((m) => `<div class="wb-row"><span class="grow">${esc(m)}</span><button class="btn sm" data-m="${esc(m)}">Open</button></div>`).join('') : '<div class="wb-row muted">Put programs in the My Apps folder and they appear here.</div>'}<div class="wb-row"><span class="grow"></span><button class="btn sm ghost" id="tlMine">${icon('folder')}Open My Apps folder</button></div></div>`;
      const missing = tools.filter((t) => !t.files.length && !t.install).length, part = tools.filter((t) => t.half).length;
      $('#tlSub').textContent = missing ? `${missing} of ${tools.length} not downloaded yet. Get them on your own PC first.` : part ? `All saved on this drive. Update ${part === 1 ? '1 of them' : `${part} of them`} to both open and install ${part === 1 ? 'it' : 'them'}.` : 'All saved on this drive, ready to use with no internet';
      inLists('[data-f]').forEach((b) => b.addEventListener('click', async () => {
        try { await B.toolOpen(b.dataset.t, b.dataset.f); } catch (e) { toast(e.message); }
      }));
      inLists('[data-in]').forEach((b) => b.addEventListener('click', () => installTool(b.dataset.in, b)));
      inLists('[data-g]').forEach((b) => b.addEventListener('click', () => getTools([b.dataset.g])));
      inLists('[data-how]').forEach((b) => b.addEventListener('click', () => window.WB.howTo(b.dataset.how)));
      $$('#tlList [data-m]').forEach((b) => b.addEventListener('click', () => B.mineOpen(b.dataset.m).catch((e) => toast(e.message))));
      $('#tlMine').addEventListener('click', () => B.folder('My Apps'));
    } catch (e) { $('#tlList').innerHTML = `<div class="glass card">${errBox(e.message)}</div>`; $('#ubList').innerHTML = errBox(e.message); }
  }
  async function installTool(name, b) {
    if (!confirm(`Install ${name} on this PC? It uses the copy on this drive, so it works with no internet. To remove it later, use Apps > Installed.`)) return;
    let end = null; busy(b, true); window.WB.job('toolin', { label: `Installing ${name}`, view: STICK.includes(name) ? 'usb' : 'tools' });
    try { const r = await B.toolInstall(name); end = { ok: true, text: `${name} installed` }; toast(`${name} is installed. Find it in the Start menu.${r.restart ? ' Restart the PC to finish.' : ''}`); } catch (e) { end = { ok: false, text: `${name} didn't install` }; toast(e.message); }
    window.WB.jobEnd('toolin', end); busy(b, false);
  }
  async function getTools(names) {
    if (!confirm(`Download ${names.length === 1 ? names[0] : names.length + ' tools'} from their official sources?`)) return;
    const p = $('#tlProg'); bar(p, true, 'Starting…'); busy($('#tlAll'), true); inLists('button').forEach((b) => (b.disabled = true)); window.WB.job('tools', { label: `Downloading ${names.length === 1 ? names[0] : `${names.length} tools`}`, view: names.every((x) => STICK.includes(x)) ? 'usb' : 'tools' });
    const off = B.onProgress((l) => bar(p, true, l));
    try { const r = await B.toolsGet(names), bad = r.filter((x) => !x.ok), part = r.filter((x) => x.part); toast(bad.length ? `Didn't download: ${bad.map((x) => `${x.name} (${x.error})`).join('; ')}. Earlier copies were kept.` : part.length ? `${plural(r.length, 'tool')} saved. ${part.map((x) => x.name).join(', ')} can only be installed for now, not opened from this drive.` : `${plural(r.length, 'tool')} ready`); } catch (e) { toast(e.message); }
    window.WB.jobEnd('tools'); off(); bar(p, false); busy($('#tlAll'), false); loadTools();
  }
  $('#tlAll').addEventListener('click', () => tools && getTools(tools.map((t) => t.name)));
  $$('[data-url]').forEach((b) => b.addEventListener('click', () => hk.open(b.dataset.url)));
  $('#tlIso').addEventListener('click', () => B.folder('Windows ISO'));

  /* ── new PC setup ── */
  let apps = null; const pick = new Set();
  const BASIC = ['Mozilla.Firefox', 'TheDocumentFoundation.LibreOffice', 'SumatraPDF.SumatraPDF', 'VideoLAN.VLC', '7zip.7zip'];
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
    const p = $('#suProg'); $('#suLbl').textContent = 'Saving installers'; window.WB.job('setup', { label: `Saving ${plural(pick.size, 'installer')}`, view: 'setup' }); let end = null; busy($('#suSave'), true); $('#suGo').disabled = true; bar(p, true, 'Starting…');
    const off = B.onInstall((x) => { bar(p, true, `${x.name}: ${x.line}`); $('.fill', p).style.width = `${(x.index / x.total) * 100}%`; $('.nums', p).textContent = `${x.index + 1} of ${x.total}`; });
    try {
      const r = await B.appsSave([...pick]); apps = await B.apps(); paintSaved();
      r.forEach((x) => { const el = $(`[data-r="${CSS.escape(x.id)}"]`), a = apps.find((y) => y.id === x.id); el.className = 'res small ' + (x.ok ? '' : 'bad'); el.title = x.ok ? '' : x.error; if (x.ok && a.saved) el.innerHTML = savedTag(a); else el.textContent = 'Not saved'; });
      const bad = r.filter((x) => !x.ok).length; end = { ok: !bad, text: bad ? `${plural(bad, 'installer')} didn't save` : `${plural(r.length, 'installer')} saved` }; toast(bad ? `${bad} didn't save. Hover over "Not saved" to see why.` : `${plural(r.length, 'installer')} saved for offline`);
    } catch (e) { toast(e.message); }
    window.WB.jobEnd('setup', end); off(); bar(p, false); busy($('#suSave'), false); paintPick();
  });
  $('#suGo').addEventListener('click', async () => {
    if (!confirm(`Install ${plural(pick.size, 'app')}?`)) return;
    const p = $('#suProg'); $('#suLbl').textContent = 'Installing apps'; window.WB.job('setup', { label: `Installing ${plural(pick.size, 'app')}`, view: 'setup' }); let end = null; busy($('#suGo'), true); $('#suSave').disabled = true; bar(p, true, 'Starting…');
    const off = B.onInstall((x) => { bar(p, true, `${x.name}: ${x.line}`); $('.fill', p).style.width = `${(x.index / x.total) * 100}%`; $('.nums', p).textContent = `${x.index + 1} of ${x.total}`; });
    try {
      const r = await B.install([...pick]);
      r.forEach((x) => { const el = $(`[data-r="${CSS.escape(x.id)}"]`); el.className = 'res small ' + (x.ok ? 'good' : 'bad'); el.textContent = x.already ? 'Already installed' : x.ok ? (x.offline ? 'Installed (saved copy)' : 'Installed') : 'Failed'; el.title = x.ok ? '' : x.error; if (x.ok) pick.delete(x.id); });
      const bad = r.filter((x) => !x.ok).length; end = { ok: !bad, text: bad ? `${plural(bad, 'app')} didn't install` : `${plural(r.length, 'app')} installed` }; toast(bad ? `${bad} didn't install. Hover over "Failed" to see why.` : 'All installed');
    } catch (e) { toast(e.message); }
    window.WB.jobEnd('setup', end); off(); bar(p, false); busy($('#suGo'), false); paintPick();
  });
  const paintCopy = async () => { try { const v = await B.debloatCopy(); $('#suCopy').textContent = v ? `Offline copy: ${v}` : 'No offline copy. Choose Update offline copy while online.'; } catch { /* not shown */ } };
  B.onDebloatCopy(() => paintCopy());
  $('#suCopyUpd').addEventListener('click', async () => { const b = $('#suCopyUpd'); busy(b, true); window.WB.job('debloat', { label: 'Updating the Win11Debloat copy', view: 'setup' }); try { toast((await B.debloatUpdate()).msg); } catch (e) { toast(e.message); } window.WB.jobEnd('debloat'); busy(b, false); paintCopy(); });
  $('#suDebloat').addEventListener('click', async () => { if (!confirm("Open Win11Debloat? It creates a restore point, then runs the current version from its author's site, or the offline copy if there's no internet.")) return; try { await B.debloat(); } catch (e) { toast(e.message); } });

  /* ── everything saved on the drive ── */
  let drBusy = false;
  async function paintDrive() {
    try {
      const s = await B.driveState(); $('#drMine').checked = s.mine; if (drBusy) return s;
      $('#drGo').disabled = !s.count;
      setTile('Dr', s.count ? `${s.count} saved` : 'None yet', !s.count ? 'Download them in Tools and New PC setup' : s.at ? `Checked ${new Date(s.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${s.mine ? ' · updates by itself here' : ''}` : 'Not checked for updates yet');
      return s;
    } catch { return null; }
  }
  B.onDrive((x) => {
    if (x.phase === 'done') { window.WB.jobEnd('drive'); drBusy = false; $('#drGo').textContent = 'Update all'; tools = null; apps = null; paintDrive(); toast(x.stopped ? 'Stopped. Anything not finished kept its earlier copy.' : x.failed.length ? `${x.updated.length} updated. Kept the earlier copy of: ${x.failed.join('; ')}` : x.updated.length ? `Updated ${x.updated.join(', ')}` : `Everything saved is up to date${x.unknown ? `, except ${x.unknown} that couldn't be checked` : ''}`); if ($('#v-tools').classList.contains('on') || $('#v-usb').classList.contains('on')) loadTools(); if ($('#v-setup').classList.contains('on')) loadSetup(); return; }
    drBusy = true; $('#drGo').textContent = 'Stop'; $('#drGo').disabled = false;
    window.WB.job('drive', { label: x.phase === 'check' ? 'Checking saved tools and installers' : `Updating ${x.name}`, view: 'overview', pct: (x.index / x.total) * 100, nums: `${x.index + 1} of ${x.total}`, stop: () => $('#drGo').click() });
    setTile('Dr', `${x.index + 1} of ${x.total}`, x.phase === 'check' ? `Checking ${x.name}` : `Updating ${x.name}`);
  });
  $('#drGo').addEventListener('click', async () => {
    if (drBusy) { $('#drGo').disabled = true; setTile('Dr', 'Stopping…', 'Finishing the current file'); return B.driveStop(); }
    const s = await paintDrive(); if (!s) return;
    if (!s.mine && !confirm(`Check ${plural(s.count, 'saved tool')} and installer copies for updates? This can download a few GB on this PC's internet.`)) return;
    drBusy = true; $('#drGo').textContent = 'Stop'; setTile('Dr', '…', 'Starting…');
    try { await B.driveUpdate(); if (!s.mine && !s.asked) { await B.driveMine(confirm('Is this your own PC? If so, the app can do this by itself when you open it here, at most once a day.')); } } catch (e) { drBusy = false; window.WB.jobEnd('drive'); $('#drGo').textContent = 'Update all'; toast(e.message); }
    paintDrive();
  });
  $('#drMine').addEventListener('change', async (e) => { await B.driveMine(e.target.checked); paintDrive(); });
  paintDrive();
  setTimeout(() => { if (!$('#enBox').innerHTML) loadEnc(true); }, 6000); // a drive may still be decrypting from before a restart

  window.WB.checkGpu = checkGpu; window.WB.checkHealth = checkHealth; window.WB.recheck = recheck; window.WB.paintHealth = paintHealth; window.WB.drvState = drvState;
  window.WB.onShow = (v) => {
    if (v === 'overview') { paintDrive(); window.WB.suggest(); }
    if (v === 'health' && !health) checkHealth();
    if (v === 'activity') window.WB.loadActivity();
    if (v === 'repair' && !repairsShown) loadRepairs();
    if (v === 'backup') loadBackup();
    if (v === 'keys') loadEnc(!!$('#enBox').innerHTML);
    if ((v === 'tools' || v === 'usb') && !tools) loadTools();
    if (v === 'setup') { loadSetup(); paintCopy(); }
    if (v === 'drv' && !drvBusy) { paintDrv(); if (!drv) drvState(); }
    if (v === 'nv' && !$('#nvBox').innerHTML) checkGpu();
  };
})();
