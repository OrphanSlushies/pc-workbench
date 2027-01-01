/* PC Workbench — Home > Activity: what was done on this PC, and on the others this drive has been used on */
(() => {
  const { $, $$, esc, icon, loading, errBox } = window.WB, B = window.hk.bench;
  const box = $('#acList'), sel = $('#acPc'), q = $('#acQ'), STEP = 200;
  const ICONS = { updates: 'up', drivers: 'chip', apps: 'apps', startup: 'power', clean: 'broom', repair: 'wrench', tools: 'folder', backup: 'save', keys: 'shield', check: 'pulse', earlier: 'clock' };
  let data = null, want = '', max = STEP, asked = 0;
  const on = () => $('#v-activity').classList.contains('on');
  function dayName(t) {
    const d = new Date(t), now = new Date(), y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const full = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
    return d.toDateString() === now.toDateString() ? `Today, ${full}` : d.toDateString() === y.toDateString() ? `Yesterday, ${full}` : full;
  }
  const time = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  function paint() {
    const pc = data.pcs.find((p) => p.key === data.key), here = !pc || pc.here, text = q.value.trim().toLowerCase();
    $('#acPick').classList.toggle('hidden', data.pcs.length < 2);
    sel.innerHTML = data.pcs.map((p) => `<option value="${esc(p.key)}">${esc(p.name)}${p.here ? ' (this PC)' : ''}</option>`).join(''); sel.value = data.key;
    $('#acSub').textContent = `What PC Workbench has done on ${here ? 'this PC' : pc.name}`;
    const hits = text ? data.rows.filter((x) => x.text.toLowerCase().includes(text)) : data.rows, L = hits.slice(0, max), days = [];
    for (const x of L) { const d = dayName(x.at); if (!days.length || days[days.length - 1].d !== d) days.push({ d, rows: [] }); days[days.length - 1].rows.push(x); }
    box.innerHTML = days.map(({ d, rows }) => `<div class="glass card ac-day"><h3 class="wb-h">${esc(d)}</h3>${rows.map((x) => `<div class="wb-row ac-row">${icon(ICONS[x.kind] || 'clock')}<span class="grow">${esc(x.text)}</span>${x.ok === false ? '<span class="badge warn">Check</span>' : ''}<span class="muted small ac-t">${esc(time(x.at))}</span></div>`).join('')}</div>`).join('')
      || `<div class="glass empty">${icon('clock')}<div class="big">${text ? 'Nothing found' : 'Nothing yet'}</div><div>${text ? 'Try another word.' : 'Repairs, updates, installs, clean ups and tests are listed here as you do them.'}</div></div>`;
    if (hits.length > max) { box.insertAdjacentHTML('beforeend', '<div class="ac-more"><button class="btn" id="acMore">Show older</button></div>'); $('#acMore').addEventListener('click', () => { max += STEP; paint(); }); }
  }
  async function load() {
    const n = ++asked; if (!data) box.innerHTML = `<div class="glass">${loading('Reading the list…')}</div>`;
    try { const r = await B.activity(want); if (n === asked) { data = r; paint(); } } catch (e) { if (n === asked) box.innerHTML = `<div class="glass card">${errBox(e.message)}</div>`; }
  }
  sel.addEventListener('change', () => { want = sel.value; max = STEP; $('#v-activity .vbody').scrollTop = 0; load(); });
  q.addEventListener('input', () => { max = STEP; if (data) paint(); });
  B.onActivity(() => { if (on()) load(); });
  window.WB.loadActivity = load;
})();
