/* PC Workbench — hands-on hardware tests: keyboard, mouse and trackpad, screen, speakers, microphone, battery */
(() => {
  const { $, $$, esc, icon, toast, busy, loading, errBox } = window.WB;
  const hk = window.hk, B = hk.bench;
  const TESTS = [
    ['keyboard', 'keys', 'Keyboard', 'Press every key'], ['mouse', 'mouse', 'Mouse and trackpad', 'Buttons, scrolling, dead spots'], ['screen', 'image', 'Screen', 'Dead pixels, uneven light, touch'],
    ['sound', 'music', 'Speakers', 'Left, right, buzzing'], ['mic', 'mic', 'Microphone', 'Record and play back'], ['battery', 'power', 'Battery', 'How much charge it still holds'],
  ];
  let cur = '', done = {}, stopFn = null, auto = () => '';
  const active = () => $('#v-hw').classList.contains('on') && !document.querySelector('.modal.on, .modal.open');
  const stop = () => { if (stopFn) { const f = stopFn; stopFn = null; f(); } auto = () => ''; };

  function paintTabs() {
    $('#hwTabs').innerHTML = TESTS.map(([id, ic, name, sub]) => { const r = done[id]; return `<button title="${sub}" class="gd-card hw-tab${cur === id ? ' rec' : ''}" data-id="${id}">${icon(ic)}<b>${name}</b>${r ? `<span class="badge ${r.ok ? 'good' : 'bad'}">${r.ok ? 'Works' : 'Problem'}</span>` : ''}</button>`; }).join('');
    $$('#hwTabs button').forEach((b) => b.addEventListener('click', () => open(b.dataset.id)));
    const n = Object.keys(done).length, bad = Object.values(done).filter((r) => !r.ok).length;
    $('#hwSub').textContent = n ? `${n} of ${TESTS.length} tested${bad ? `, ${bad} with a problem` : ''}` : 'Try each part yourself. Results go in the saved report.';
  }
  function paintResult() {
    const r = done[cur];
    $('#hwEnd').innerHTML = cur ? `<div class="wb-form"><b>How did it do?</b><input id="hwNote" class="grow" maxlength="300" placeholder="Note for the report (optional)" value="${esc(r ? r.note : '')}"><button class="btn sm${r && r.ok ? ' primary' : ''}" data-ok="1">Works</button><button class="btn sm${r && !r.ok ? ' primary' : ''}" data-ok="">Has a problem</button></div>` : '';
    $$('#hwEnd [data-ok]').forEach((b) => b.addEventListener('click', () => { const ok = !!b.dataset.ok; mark(ok, $('#hwNote').value.trim() || (ok ? '' : auto())); }));
  }
  async function mark(ok, note, id = cur, quiet) { try { done = await B.hwSet(id, ok, note); if (!quiet) toast(ok ? 'Saved as working' : 'Saved as a problem'); } catch (e) { toast(e.message); } paintTabs(); if (id === cur) paintResult(); }
  function open(id) { stop(); cur = id; paintTabs(); $('#hwBox').innerHTML = ''; RUN[id]($('#hwBox')); paintResult(); if (document.activeElement) document.activeElement.blur(); }

  /* ── keyboard ── */
  const K = (s) => s.split(' ').map((x) => { const [code, label, w] = x.split('|'); return { code, label: label || code.replace(/^(Key|Digit)/, ''), w: Number(w) || 1 }; });
  const MAIN = [
    'Escape|Esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 Delete|Del',
    'Backquote|` Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus|- Equal|= Backspace|Back|2',
    'Tab|Tab|1.5 KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft|[ BracketRight|] Backslash|\\|1.5',
    'CapsLock|Caps|1.8 KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon|; Quote|\' Enter|Enter|2.2',
    'ShiftLeft|Shift|2.3 KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma|, Period|. Slash|/ ShiftRight|Shift|2.7',
    'ControlLeft|Ctrl|1.4 MetaLeft|Win|1.2 AltLeft|Alt|1.2 Space|Space|6 AltRight|Alt|1.2 ControlRight|Ctrl|1.4 ArrowLeft|← ArrowUp|↑ ArrowDown|↓ ArrowRight|→',
  ].map(K);
  const PAD = ['PrintScreen|PrtSc ScrollLock|ScrLk Pause|Pause Insert|Ins Home|Home PageUp|PgUp End|End PageDown|PgDn', 'NumLock|Num NumpadDivide|/ NumpadMultiply|* NumpadSubtract|- Numpad7|7 Numpad8|8 Numpad9|9 NumpadAdd|+', 'Numpad4|4 Numpad5|5 Numpad6|6 Numpad1|1 Numpad2|2 Numpad3|3 Numpad0|0 NumpadDecimal|. NumpadEnter|Enter'].map(K);
  const CHATTER = 45; // the same key again this soon after letting go is a bouncing switch, not a finger
  function keyboard(box) {
    const seen = new Set(), twice = new Set(), held = new Map(), up = new Map(), extra = new Map(); let pad = false;
    const known = new Map([...MAIN, ...PAD].flat().map((k) => [k.code, k]));
    const keyHtml = (k) => `<span class="hw-key" data-c="${k.code}" style="flex:${k.w} ${k.w} 0">${esc(k.label)}</span>`;
    box.innerHTML = `<div class="wb-form"><div class="grow"><b id="kbLast">Press every key</b><div class="muted small" id="kbCount"></div></div><label class="tog"><input type="checkbox" id="kbPad"><span></span>Number pad and extra keys</label><button class="btn sm ghost" id="kbReset">Start over</button></div>
      <div class="hw-kb">${MAIN.map((r) => `<div class="hw-row">${r.map(keyHtml).join('')}</div>`).join('')}</div><div class="hw-kb hidden" id="kbExtra">${PAD.map((r) => `<div class="hw-row">${r.map(keyHtml).join('')}</div>`).join('')}</div>
      <div class="small" id="kbWarn"></div><p class="muted small">Green works, blue is held down, yellow pressed twice from one press. A key that stays blue is stuck. Fn sends nothing on most laptops, so test it with a key like brightness. The Windows key opens Start as usual. What you press isn't saved.</p>`;
    const need = () => [...MAIN, ...(pad ? PAD : [])].flat().filter((k) => !seen.has(k.code));
    const paint = () => {
      $$('.hw-key', box).forEach((e) => { const c = e.dataset.c; e.className = 'hw-key' + (held.has(c) ? ' down' : twice.has(c) ? ' twice' : seen.has(c) ? ' ok' : ''); });
      const n = need().length; $('#kbCount', box).textContent = n ? `${n} left` : 'Every key works'; $('#kbCount', box).className = 'small ' + (n ? 'muted' : 'good');
      const w = []; if (twice.size) w.push(`Pressed twice from one press: ${names([...twice])}`); if (extra.size) w.push(`Other keys seen: ${[...extra.values()].join(', ')}`); $('#kbWarn', box).textContent = w.join('. ');
    };
    const names = (L) => L.map((c) => (known.get(c) || { label: c }).label).join(', ');
    const on = (e) => {
      if (!active() || (e.target && e.target.id === 'hwNote')) return;
      e.preventDefault(); e.stopImmediatePropagation(); const c = e.code || e.key; if (e.repeat || !c || c === 'Unidentified') return;
      const t = performance.now(); if (up.has(c) && t - up.get(c) < CHATTER) twice.add(c);
      held.set(c, t); seen.add(c); if (!known.has(c)) extra.set(c, e.key && e.key.length > 1 ? e.key : c);
      if (!pad && PAD.flat().some((k) => k.code === c)) { pad = true; $('#kbPad', box).checked = true; $('#kbExtra', box).classList.remove('hidden'); }
      $('#kbLast', box).textContent = known.has(c) ? names([c]) : extra.get(c); paint();
    };
    const off = (e) => {
      if (!active() || (e.target && e.target.id === 'hwNote')) return;
      e.preventDefault(); e.stopImmediatePropagation(); const c = e.code || e.key; if (!c) return;
      if (!held.has(c)) seen.add(c); // Print Screen only reports letting go
      held.delete(c); up.set(c, performance.now()); paint();
    };
    const clear = () => { held.clear(); paint(); };
    window.addEventListener('keydown', on, true); window.addEventListener('keyup', off, true); window.addEventListener('blur', clear);
    $('#kbPad', box).addEventListener('change', (e) => { pad = e.target.checked; $('#kbExtra', box).classList.toggle('hidden', !pad); e.target.blur(); paint(); });
    $('#kbReset', box).addEventListener('click', (e) => { seen.clear(); twice.clear(); extra.clear(); held.clear(); up.clear(); e.currentTarget.blur(); paint(); });
    auto = () => { const n = need(), t = []; if (seen.size && n.length && n.length <= 30) t.push(`No response: ${n.map((k) => k.label).join(', ')}`); if (twice.size) t.push(`Double presses: ${names([...twice])}`); return t.join('. '); };
    stopFn = () => { window.removeEventListener('keydown', on, true); window.removeEventListener('keyup', off, true); window.removeEventListener('blur', clear); };
    paint();
  }

  /* ── mouse and trackpad ── */
  const PARTS = [['b0', 'Left click'], ['b1', 'Middle click'], ['b2', 'Right click'], ['dbl', 'Double-click'], ['drag', 'Click and drag'], ['su', 'Scroll up'], ['sd', 'Scroll down'], ['sx', 'Scroll sideways'], ['pinch', 'Pinch to zoom'], ['b3', 'Back button'], ['b4', 'Forward button']];
  function grid(cv, cols, rows) {
    const x = cv.getContext('2d'), hit = new Set(); let last = null;
    const size = () => { const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d; x.setTransform(d, 0, 0, d, 0, 0); draw(); };
    const cell = (k) => { const r = cv.getBoundingClientRect(), w = r.width / cols, h = r.height / rows; x.fillRect((k % cols) * w + 1, Math.floor(k / cols) * h + 1, w - 2, h - 2); };
    const draw = () => { const r = cv.getBoundingClientRect(); x.clearRect(0, 0, r.width, r.height); for (let k = 0; k < cols * rows; k++) { x.fillStyle = hit.has(k) ? 'rgba(52,211,153,.55)' : 'rgba(140,150,175,.13)'; cell(k); } };
    const at = (px, py) => { const r = cv.getBoundingClientRect(), a = Math.floor((px / r.width) * cols), b = Math.floor((py / r.height) * rows); if (a < 0 || b < 0 || a >= cols || b >= rows) return; const k = b * cols + a; if (!hit.has(k)) { hit.add(k); x.fillStyle = 'rgba(52,211,153,.55)'; x.clearRect(...rect(k)); cell(k); } };
    const rect = (k) => { const r = cv.getBoundingClientRect(), w = r.width / cols, h = r.height / rows; return [(k % cols) * w, Math.floor(k / cols) * h, w, h]; };
    const move = (px, py, id) => { if (last && last.id === id) { const n = Math.ceil(Math.hypot(px - last.x, py - last.y) / 8); for (let i = 1; i <= n; i++) at(last.x + ((px - last.x) * i) / n, last.y + ((py - last.y) * i) / n); } else at(px, py); last = { x: px, y: py, id }; };
    return { size, move, lift: () => { last = null; }, reset: () => { hit.clear(); last = null; draw(); }, pct: () => Math.round((100 * hit.size) / (cols * rows)) };
  }
  function mouse(box) {
    const seen = new Set(), lastUp = {}; let bounce = 0, down = null;
    box.innerHTML = `<div class="wb-form"><div class="grow"><b>Try each action in the box</b><div class="muted small">Move over every square, slowly. The pointer should be smooth, with no jumps.</div></div><span class="small" id="msPct"></span><button class="btn sm ghost" id="msReset">Start over</button></div>
      <div class="hw-parts">${PARTS.map(([k, n]) => `<span class="hw-key" data-p="${k}">${n}</span>`).join('')}</div><canvas class="hw-area" id="msArea"></canvas><div class="small warn" id="msWarn"></div>
      <p class="muted small">On a trackpad: tap or press for left click, two fingers for right click and scrolling, and press all the way into each corner. Skip anything this mouse doesn't have, such as Back or sideways scrolling.</p>`;
    const cv = $('#msArea', box), g = grid(cv, 24, 9);
    const hit = (k) => { if (seen.has(k)) return; seen.add(k); $(`[data-p="${k}"]`, box).classList.add('ok'); };
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const L = {
      pointermove: (e) => { for (const v of (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e])) g.move(...pos(v), 1); $('#msPct', box).textContent = `${g.pct()}% covered`; if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 60) hit('drag'); },
      pointerleave: () => g.lift(),
      mousedown: (e) => { e.preventDefault(); const t = performance.now(); if (lastUp[e.button] && t - lastUp[e.button] < CHATTER) { bounce++; $('#msWarn', box).textContent = `${bounce} accidental double-click${bounce === 1 ? '' : 's'}. If you only clicked once, the button is wearing out.`; } hit('b' + e.button); if (e.button === 0) down = [e.clientX, e.clientY]; },
      mouseup: (e) => { e.preventDefault(); lastUp[e.button] = performance.now(); down = null; }, dblclick: () => hit('dbl'), contextmenu: (e) => e.preventDefault(), auxclick: (e) => e.preventDefault(),
      wheel: (e) => { e.preventDefault(); if (e.ctrlKey) return hit('pinch'); if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || (e.shiftKey && e.deltaY)) return hit('sx'); if (e.deltaY < 0) hit('su'); else if (e.deltaY > 0) hit('sd'); },
    };
    for (const [k, f] of Object.entries(L)) cv.addEventListener(k, f, { passive: false });
    const sz = () => g.size(); window.addEventListener('resize', sz); g.size(); const lift = () => { down = null; }; window.addEventListener('mouseup', lift);
    $('#msReset', box).addEventListener('click', () => { seen.clear(); bounce = 0; g.reset(); $('#msWarn', box).textContent = $('#msPct', box).textContent = ''; $$('[data-p]', box).forEach((e) => e.classList.remove('ok')); });
    auto = () => { const t = [], miss = PARTS.slice(0, 7).filter(([k]) => !seen.has(k)).map(([, n]) => n); if (seen.size && miss.length) t.push(`No response: ${miss.join(', ')}`); if (bounce) t.push(`Accidental double-clicks: ${bounce}`); return t.join('. '); };
    stopFn = () => { window.removeEventListener('resize', sz); window.removeEventListener('mouseup', lift); };
  }

  /* ── screen ── */
  const FULL = [
    ['Black', '#000', 'Look for bright dots and for light leaking from the edges. Dim the room if you can.'], ['White', '#fff', 'Look for dark dots, stains and dim patches.'], ['Red', '#f00', 'Look for dots of another color.'], ['Green', '#0f0', 'Look for dots of another color.'], ['Blue', '#00f', 'Look for dots of another color.'],
    ['Gray', '#808080', 'Look for blotches, bands and burned-in shapes.'], ['Fade', 'linear-gradient(90deg,#000,#fff)', 'The fade should be smooth, without hard stripes.'], ['Fine lines', 'repeating-linear-gradient(90deg,#000 0 1px,#fff 1px 2px)', 'Should look evenly gray. Shimmer or color means the wrong resolution or a loose cable.'], ['Touch', 'touch', 'Touchscreen only: slide a finger over every square.'],
  ];
  function screen(box) {
    box.innerHTML = `<div class="wb-form"><div class="grow"><b>Full-screen colors</b><div class="muted small">Wipe the screen first. Click or press the right arrow for the next color, left arrow to go back, and Esc to finish.</div></div><button class="btn primary" id="scGo">Start</button></div>
      <div class="hw-swatches">${FULL.map(([n, c], i) => `<button class="hw-sw" data-i="${i}"><i style="background:${c === 'touch' ? 'repeating-conic-gradient(#34d399 0 25%,#1c2436 0 50%) 0 0/16px 16px' : c}"></i>${n}</button>`).join('')}</div>
      <p class="muted small" id="scInfo"></p><p class="muted small">More than one screen? Drag this window to each one and run it again.</p>`;
    $('#scInfo', box).textContent = `This screen: ${Math.round(window.screen.width * devicePixelRatio)} × ${Math.round(window.screen.height * devicePixelRatio)}, ${Math.round(devicePixelRatio * 100)}% scaling${navigator.maxTouchPoints ? `, touchscreen with ${navigator.maxTouchPoints} touch points` : ', no touchscreen found'}.`;
    let el = null, tip = 0;
    const list = FULL.map((_, i) => i).filter((i) => FULL[i][1] !== 'touch' || navigator.maxTouchPoints);
    const close = () => { if (!el) return; const e = el; el = null; clearTimeout(tip); window.removeEventListener('keydown', key, true); document.removeEventListener('fullscreenchange', fs); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); e.remove(); };
    const fs = () => { if (!document.fullscreenElement) close(); };
    let at = 0, g = null;
    const paint = () => {
      const [n, c, t] = FULL[at]; el.innerHTML = `<div class="hw-tip"><b>${n}</b> ${t}</div>`; g = null; el.style.background = c === 'touch' ? '#0b1020' : c;
      if (c === 'touch') { const cv = document.createElement('canvas'); el.prepend(cv); g = grid(cv, 20, 12); g.size(); cv.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') g.move(e.clientX, e.clientY, e.pointerId); }); cv.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { g.lift(); g.move(e.clientX, e.clientY, e.pointerId); } }); }
      clearTimeout(tip); if (c !== 'touch') tip = setTimeout(() => { const x = el && $('.hw-tip', el); if (x) x.classList.add('gone'); }, 2600);
    };
    const step = (d) => { const i = list.indexOf(at) + d; if (i >= list.length) return close(); at = list[Math.max(0, i)]; paint(); };
    const key = (e) => { e.preventDefault(); e.stopImmediatePropagation(); if (e.key === 'Escape') close(); else if (['ArrowLeft', 'ArrowUp', 'Backspace'].includes(e.key)) step(-1); else if (!e.repeat && ['ArrowRight', 'ArrowDown', ' ', 'Enter'].includes(e.key)) step(1); };
    async function start(i) {
      if (FULL[i][1] === 'touch' && !navigator.maxTouchPoints) return toast('No touchscreen found on this PC');
      at = i; el = document.createElement('div'); el.className = 'hw-full'; document.body.append(el);
      try { await el.requestFullscreen({ navigationUI: 'hide' }); } catch { el.remove(); el = null; return toast("Couldn't go full screen. Maximize the window and try again."); }
      window.addEventListener('keydown', key, true); document.addEventListener('fullscreenchange', fs);
      el.addEventListener('click', (e) => { if (e.pointerType !== 'touch' || !g) step(1); }); el.addEventListener('contextmenu', (e) => { e.preventDefault(); step(-1); });
      // the window reaches full size a moment after the request is granted
      window.addEventListener('resize', () => { if (el && g) g.size(); }, { once: true }); paint();
      setTimeout(() => { if (el && (window.innerWidth < window.screen.width - 2 || window.innerHeight < window.screen.height - 2)) { close(); toast("The colors didn't cover the whole screen. Maximize the window and try again."); } }, 1500);
    }
    $('#scGo', box).addEventListener('click', () => start(0)); $$('.hw-sw', box).forEach((b) => b.addEventListener('click', () => start(+b.dataset.i)));
    stopFn = close;
  }

  /* ── speakers ── */
  function sound(box) {
    box.innerHTML = `<div class="wb-form"><div class="grow"><b id="spNow">Pick a sound</b><div class="muted small">Start quiet, then turn it up. Unplug headphones to test the built-in speakers.</div></div><label class="small muted">Volume <input type="range" id="spVol" min="2" max="60" value="15"></label><button class="btn sm" id="spStop" disabled>Stop</button></div>
      <div class="hw-spk"><button class="btn" data-s="left">Left speaker</button><button class="btn" data-s="both">Both</button><button class="btn" data-s="right">Right speaker</button></div>
      <div class="wb-links"><button class="btn sm" data-s="low">Low notes</button><button class="btn sm" data-s="mid">Middle</button><button class="btn sm" data-s="high">High notes</button><button class="btn sm" data-s="sweep">Slide from low to high</button><button class="btn sm ghost" id="spSet">Sound settings</button></div>
      <p class="muted small">Left and Right should each come from their own side. Buzzing or rattling during the slide usually means a damaged speaker. Small laptop speakers barely play the lowest notes, which is normal.</p>`;
    let ac = null, node = null, timer = 0;
    const vol = () => (Number($('#spVol', box).value) / 100) ** 1.5;
    const end = () => { clearInterval(timer); timer = 0; if (node) { const { o, g } = node; node = null; try { g.gain.cancelScheduledValues(ac.currentTime); g.gain.setTargetAtTime(0, ac.currentTime, 0.02); o.forEach((x) => x.stop(ac.currentTime + 0.15)); } catch { /* already ended */ } } const s = $('#spStop', box); if (s) { s.disabled = true; $('#spNow', box).textContent = 'Pick a sound'; $$('[data-s]', box).forEach((b) => b.classList.remove('primary')); } };
    async function play(kind, b) {
      end(); try { ac = ac || new AudioContext(); await ac.resume(); } catch { return toast('No sound output was found'); }
      const t = ac.currentTime, g = ac.createGain(), p = ac.createStereoPanner(), secs = kind === 'sweep' ? 14 : ['low', 'mid', 'high'].includes(kind) ? 3 : 2.4;
      p.pan.value = kind === 'left' ? -1 : kind === 'right' ? 1 : 0; g.gain.value = 0; g.connect(p).connect(ac.destination);
      const tones = { low: [90], mid: [500], high: [6000], sweep: [60] }[kind] || [440, 660], o = tones.map((f) => { const x = ac.createOscillator(); x.frequency.value = f; x.connect(g); return x; });
      if (kind === 'sweep') { o[0].frequency.setValueAtTime(60, t); o[0].frequency.exponentialRampToValueAtTime(12000, t + secs); }
      node = { o, g }; const me = node; g.gain.setTargetAtTime(vol() / tones.length, t, 0.03); o.forEach((x) => x.start(t)); o[0].onended = () => { if (node === me) end(); }; o.forEach((x) => x.stop(t + secs));
      b.classList.add('primary'); $('#spStop', box).disabled = false; $('#spNow', box).textContent = 'Playing: ' + b.textContent;
      if (kind === 'sweep') timer = setInterval(() => { $('#spNow', box).textContent = `Playing: ${Math.round(60 * (12000 / 60) ** Math.min(1, (ac.currentTime - t) / secs))} Hz`; }, 100);
    }
    $$('[data-s]', box).forEach((b) => b.addEventListener('click', () => play(b.dataset.s, b))); $('#spStop', box).addEventListener('click', end);
    $('#spVol', box).addEventListener('input', () => { if (node) node.g.gain.setTargetAtTime(vol() / node.o.length, ac.currentTime, 0.03); }); $('#spSet', box).addEventListener('click', () => hk.open('ms-settings:sound'));
    stopFn = () => { end(); if (ac) setTimeout(() => ac.close().catch(() => {}), 250); };
  }

  /* ── microphone ── */
  function mic(box) {
    box.innerHTML = `<div class="wb-form"><div class="grow"><b id="mcNow">Say something for 5 seconds, then listen to it</b><div class="muted small" id="mcName">The recording stays in memory and is thrown away.</div></div><button class="btn primary" id="mcGo">Record</button><button class="btn sm ghost" id="mcSet">Microphone settings</button></div>
      <div class="hw-meter"><div id="mcBar"></div></div><p class="muted small">The bar should jump when you speak and nearly stop when you're quiet. No movement? Check for a mute key, a camera or mic switch on the side, and that desktop apps can use the microphone in Windows settings.</p>`;
    let stream = null, ac = null, raf = 0, rec = null, over = false, peak = 0;
    const release = () => { cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; };
    $('#mcSet', box).addEventListener('click', () => hk.open('ms-settings:privacy-microphone'));
    $('#mcGo', box).addEventListener('click', async () => {
      const b = $('#mcGo', box), say = (t) => { $('#mcNow', box).textContent = t; }; busy(b, true); peak = 0;
      try {
        const got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        if (over) return got.getTracks().forEach((t) => t.stop());
        stream = got; $('#mcName', box).textContent = stream.getAudioTracks()[0].label || 'Microphone'; ac = ac || new AudioContext(); await ac.resume();
        const an = ac.createAnalyser(), buf = new Float32Array(an.fftSize); ac.createMediaStreamSource(stream).connect(an);
        const draw = () => { an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); peak = Math.max(peak, m); $('#mcBar', box).style.width = `${Math.min(100, Math.sqrt(m) * 100)}%`; raf = requestAnimationFrame(draw); }; draw();
        const parts = []; rec = new MediaRecorder(stream); rec.ondataavailable = (e) => parts.push(e.data); const ended = new Promise((r) => { rec.onstop = r; }); rec.start();
        for (let s = 5; s > 0 && !over; s--) { say(`Recording… ${s}`); await new Promise((r) => setTimeout(r, 1000)); }
        if (rec.state !== 'inactive') rec.stop(); await ended; release(); if (over) return; $('#mcBar', box).style.width = '0';
        const a = await ac.decodeAudioData(await new Blob(parts, { type: rec.mimeType }).arrayBuffer()), src = ac.createBufferSource(); src.buffer = a; src.connect(ac.destination);
        say(peak < 0.01 ? 'Almost no sound came in. Playing it back…' : 'Playing it back…'); src.start(); await new Promise((r) => { src.onended = r; }); if (!over) say(peak < 0.01 ? 'Almost no sound came in' : 'Did it sound clear?');
      } catch (e) { release(); if (!over) say(e.name === 'NotFoundError' ? 'No microphone found' : e.name === 'NotAllowedError' ? 'Windows is blocking the microphone. Turn it on in Microphone settings.' : `Couldn't record: ${e.message}`); }
      if (!over) busy(b, false);
    });
    auto = () => (rec && peak < 0.01 ? 'Almost no sound came in' : '');
    stopFn = () => { over = true; release(); if (ac) ac.close().catch(() => {}); };
  }

  /* ── battery ── */
  async function battery(box) {
    box.innerHTML = loading('Reading the battery…'); let over = false; stopFn = () => { over = true; };
    let r; try { r = await B.battery(); } catch (e) { if (!over) box.innerHTML = errBox(e.message); return; }
    if (over) return;
    const wh = (n) => `${(n / 1000).toFixed(1)} Wh`;
    box.innerHTML = (r.batteries.length ? r.batteries.map((b, i) => `<div class="hw-bat"><div class="hw-pct ${b.level}">${b.health == null ? '?' : b.health + '%'}</div><div class="grow"><b>${r.batteries.length > 1 ? `Battery ${i + 1}` : 'Battery health'}</b><div>${esc(b.text)}</div><div class="muted small">${[b.full && b.design ? `Holds ${wh(b.full)} of the original ${wh(b.design)}` : '', b.cycles ? `${b.cycles} charge cycles` : 'Charge cycles not reported', b.name].filter(Boolean).map(esc).join(' · ')}</div></div></div>`).join('')
      : `<div class="empty"><div class="big">No battery found</div><div>Normal for a desktop. On a laptop, the battery may be disconnected or dead.</div></div>`)
      + (r.charge != null ? `<div class="wb-row"><span class="grow">Charge now: <b>${Math.min(100, r.charge)}%</b>, ${r.plugged ? 'plugged in' : 'on battery'}</span></div>` : '')
      + `<p class="muted small">Test the charger too: plug it in and check that this changes to plugged in. A swollen battery (lifted trackpad, bulging case) is a fire risk. Stop using it, don't press on it, and have it replaced.</p><div class="wb-links"><button class="btn sm" id="btAgain">Check again</button>${r.batteries.length ? '<button class="btn sm ghost" id="btFull">Full Windows report</button>' : ''}</div>`;
    $('#btAgain', box).addEventListener('click', () => open('battery'));
    const f = $('#btFull', box); if (f) f.addEventListener('click', async () => { if (!(await window.WB.needName())) return; busy(f, true); try { await B.repair('battery'); } catch (e) { toast(e.message); } busy(f, false); });
    const k = r.batteries.filter((b) => b.health != null); if (k.length) mark(!k.some((b) => b.level === 'bad'), k.map((b) => `${b.health}% of original capacity${b.cycles ? `, ${b.cycles} cycles` : ''}`).join('; '), 'battery', true);
  }

  const RUN = { keyboard, mouse, screen, sound, mic, battery };
  const prev = window.WB.onShow;
  window.WB.onShow = async (v) => {
    prev(v); if (v !== 'hw') { if (cur) { stop(); cur = ''; $('#hwBox').innerHTML = $('#hwEnd').innerHTML = ''; } return; }
    try { done = await B.hwGet(); } catch { done = {}; } paintTabs(); $('#hwStage').classList.toggle('hidden', !cur);
  };
  $('#hwTabs').addEventListener('click', () => $('#hwStage').classList.remove('hidden'));
})();
