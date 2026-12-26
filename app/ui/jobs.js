/* PC Workbench — the bar along the bottom: everything that's running, whichever page is open */
(() => {
  const { $, $$, icon } = window.WB;
  const box = $('#jobs'), jobs = new Map(); let shown = '';
  const here = (view) => $('#v-' + view).classList.contains('on');

  function paint() {
    const key = [...jobs].map(([id, j]) => `${id}:${j.done ? 'done' : 'run'}:${j.stop ? 1 : 0}`).join('|');
    if (key !== shown) {
      shown = key; box.classList.toggle('hidden', !jobs.size);
      box.innerHTML = [...jobs].map(([id, j]) => `<div class="jb${j.done ? ' done' : ''}" data-id="${id}"><button type="button" class="jb-go" title="Open its page"><span class="dot ${j.done ? (j.ok ? 'good' : 'bad') : 'busy'}"></span><span class="jb-t"></span><span class="jb-n"></span></button>${j.done ? '' : '<div class="bar"><div class="fill"></div></div>'}${j.done ? `<button type="button" class="jb-x" data-x aria-label="Dismiss">${icon('x')}</button>` : j.stop ? '<button type="button" class="btn sm ghost" data-stop>Stop</button>' : ''}</div>`).join('');
      $$('.jb', box).forEach((el) => {
        const id = el.dataset.id, x = $('[data-x]', el), st = $('[data-stop]', el);
        $('.jb-go', el).addEventListener('click', () => window.WB.show(jobs.get(id).view));
        if (x) x.addEventListener('click', () => { jobs.delete(id); paint(); });
        if (st) st.addEventListener('click', () => { st.disabled = true; jobs.get(id).stop(); });
      });
    }
    $$('.jb', box).forEach((el) => {
      const j = jobs.get(el.dataset.id), known = j.pct != null && !isNaN(j.pct);
      $('.jb-t', el).textContent = j.label; $('.jb-go', el).title = j.label; $('.jb-n', el).textContent = j.done ? '' : j.nums || (known ? `${Math.round(j.pct)}%` : '');
      const bar = $('.bar', el); if (bar) { bar.classList.toggle('indet', !known); $('.fill', bar).style.width = known ? `${Math.max(0, Math.min(100, j.pct))}%` : ''; }
    });
  }
  // start or update a job: { label, view, pct (0 to 100, or null when unknown), nums, stop }
  window.WB.job = (id, o) => { const was = jobs.get(id); jobs.set(id, { ...(was && !was.done ? was : {}), ...o }); paint(); };
  // finish it. With a result, it stays until seen if its page isn't open.
  window.WB.jobEnd = (id, result) => {
    const j = jobs.get(id); if (!j || j.done) return;
    if (result && result.text && !here(j.view)) jobs.set(id, { view: j.view, label: result.text, done: true, ok: result.ok !== false }); else jobs.delete(id);
    paint();
  };
  window.WB.jobRunning = (id) => jobs.has(id) && !jobs.get(id).done;
  window.WB.jobsSeen = (view) => { let hit = false; for (const [id, j] of jobs) if (j.done && j.view === view) { jobs.delete(id); hit = true; } if (hit) paint(); };
  // the toast and the "Back to guide" button sit above the bar
  new ResizeObserver(() => document.documentElement.style.setProperty('--jobs-h', box.offsetHeight ? `${box.offsetHeight + 12}px` : '0px')).observe(box);
})();
