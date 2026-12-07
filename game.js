/* Wisselwerk: het speelscherm, de bediening en de koppeling met Schoolwijs. */
(function () {
  'use strict';
  const E = window.Engine, LV = window.Levels;
  const LEVELS = LV.LEVELS, CONCEPTS = LV.CONCEPTS;
  const N = E.SIZE;
  const params = new URLSearchParams(location.search);
  const TEST = params.has('selftest');
  const SHOT = params.has('shot');
  const ALL = TEST && params.has('all');   // zelftest: elke puzzel spelen
  const TIMER = TEST || SHOT || params.has('timer');   // zonder venster: tekenen met een timer

  const HEX = { red: '#e8352c', yellow: '#f4d22b', blue: '#2f7fe0', orange: '#f48a1e', green: '#45c13a', purple: '#9a48d8', brown: '#8b5a2b' };
  const NAAM = { red: 'rode', yellow: 'gele', blue: 'blauwe', orange: 'oranje', green: 'groene', purple: 'paarse', brown: 'bruine' };
  const KLEUR = { red: 'rood', yellow: 'geel', blue: 'blauw', orange: 'oranje', green: 'groen', purple: 'paars', brown: 'bruin' };
  // Snelheid 1..5 in ms per vakje. OpenTrainyard (logic.rs TicksInATick): standaard 100 beelden per tik
  // (≈ 1667 ms bij 60 beelden/s), snelste 4 beelden (≈ 67 ms). Onze vijf standen liggen binnen dat bereik.
  const TICK_MS = [1667, 1000, 650, 400, 250];

  const $ = (id) => document.getElementById(id);
  const canvas = $('board'), ctx = canvas.getContext('2d'), wrap = $('boardWrap');

  // ---------- Schoolwijs ----------
  let sw = null;
  const sent = [];
  const send = (p) => { if (p && typeof p.catch === 'function') sent.push(p.catch((e) => console.warn(e && e.message))); };
  const milestonesSent = {};
  function milestone(id) {
    if (milestonesSent[id]) return;
    milestonesSent[id] = true;
    try { send(sw && sw.evidence.milestone(id)); } catch (e) { console.warn(e); }
  }
  let progress = { solved: [], missed: [] };
  async function loadProgress() {
    try {
      if (sw && sw.storage) { const v = await sw.storage.get('voortgang'); if (v && v.solved) progress = v; return; }
      const raw = window.localStorage && localStorage.getItem('wisselwerk');
      if (raw) { const v = JSON.parse(raw); if (v && v.solved) progress = v; }
    } catch (e) { /* geen opslag: gewoon verder */ }
  }
  function saveProgress() {
    try {
      if (sw && sw.storage) send(sw.storage.set('voortgang', progress));
      else if (window.localStorage) localStorage.setItem('wisselwerk', JSON.stringify(progress));
    } catch (e) { /* geen opslag */ }
  }
  function soundOn() {
    if (TEST || SHOT) return false;
    return !(sw && sw.context && sw.context.preferences && sw.context.preferences.sound === false);
  }
  function lessMotion() {
    return !!(sw && sw.context && sw.context.preferences && sw.context.preferences.reducedMotion) ||
      (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  // ---------- Geluid (eigen eenvoudige tonen) ----------
  let actx = null;
  function tone(freq, dur, type, vol, delay) {
    if (!soundOn()) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = actx.currentTime + (delay || 0);
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(vol || 0.07, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* geen geluid */ }
  }
  const sfx = {
    draw: () => tone(660, 0.05, 'triangle', 0.04),
    erase: () => tone(240, 0.08, 'square', 0.03),
    toggle: () => { tone(500, 0.05, 'square', 0.04); tone(750, 0.05, 'square', 0.04, 0.05); },
    deliver: () => { tone(880, 0.12, 'sine', 0.07); tone(1320, 0.15, 'sine', 0.05, 0.08); },
    mix: () => tone(420, 0.18, 'sawtooth', 0.03),
    crash: () => { tone(120, 0.35, 'sawtooth', 0.08); tone(80, 0.4, 'square', 0.05, 0.05); },
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.07, i * 0.11)),
    button: () => tone(980, 0.03, 'sine', 0.03)
  };

  // ---------- Toestand ----------
  const G = {
    series: null, level: null, levelIdx: 0, board: null, sim: null, running: false, p: 0, finished: false, endWait: 0,
    eraseMode: false, undo: [], runSnap: null, fails: 0, hintUsed: false, solutionShown: false, answered: false,
    lastError: null, shownAt: 0, seen: {}, ghosts: [], effects: [], cursor: { x: 3, y: 3 }, auto: null, demo: null,
    frozen: false, size: 300, pad: 10, cs: 40, maxTilesVisited: 0, tickMs: TICK_MS[1]
  };

  // ---------- Reeks ----------
  function levelIndex(id) { return LEVELS.findIndex((l) => l.id === id); }
  function startSeries(niveau, count) {
    const from = (LV.NIVEAUS[niveau] || LV.NIVEAUS[Object.keys(LV.NIVEAUS)[0]]).from;
    const order = [];
    (progress.missed || []).forEach((id) => { const i = levelIndex(id); if (i >= 0 && order.indexOf(i) < 0) order.push(i); });
    for (let k = 0; k < LEVELS.length; k++) { const i = (from + k) % LEVELS.length; if (order.indexOf(i) < 0) order.push(i); }
    G.series = { order: order, pos: 0, count: Math.max(1, Math.min(count, 30)), done: 0, right: 0, again: [], noHelp: true };
    $('menu').hidden = true;
    nextPuzzle();
  }
  function nextPuzzle() {
    const s = G.series;
    if (s.done >= s.count) return finishSeries();
    let idx;
    const a = s.again.findIndex((x) => x.turn <= s.done);
    if (a >= 0) idx = s.again.splice(a, 1)[0].idx;
    else if (s.pos < s.order.length) idx = s.order[s.pos++];
    else if (s.again.length) idx = s.again.shift().idx;
    else idx = s.order[(s.pos++) % s.order.length];
    loadPuzzle(idx, true);
  }
  function loadPuzzle(idx, withIntro) {
    const L = LEVELS[idx];
    G.levelIdx = idx; G.level = L; G.board = new E.Board(L); G.sim = null; G.running = false; G.finished = false;
    G.undo = []; G.fails = 0; G.hintUsed = false; G.solutionShown = false; G.answered = false; G.lastError = null;
    G.shownAt = Date.now(); G.effects = []; G.ghosts = []; G.auto = null;
    setErase(false);
    $('levelName').textContent = L.name;
    $('levelNo').textContent = G.series ? 'Puzzel ' + (G.series.done + 1) + ' van ' + G.series.count : '';
    setStatus('good', 'Goed');
    say(goalText(L));
    $('btnNext').hidden = true; $('btnStart').hidden = false;
    updateButtons();
    if (withIntro && !G.seen[L.concept]) { G.seen[L.concept] = true; showIntro(L.concept); }
  }
  function goalText(L) {
    const outs = L.pieces.filter((p) => p.t === 'O').reduce((n, p) => n + p.trains.length, 0);
    const goals = L.pieces.filter((p) => p.t === 'G').length;
    return 'Breng ' + (outs === 1 ? 'de trein' : 'alle ' + outs + ' treinen') + ' naar ' + (goals === 1 ? 'het station' : 'de stations') +
      '. Elk station toont welke kleuren het wil. <b>' + CONCEPTS[L.concept].label + '</b>';
  }
  function finishSeries() {
    const s = G.series;
    if (s.noHelp && s.right === s.count && s.count >= 3) milestone('zonder-hulp');
    $('endText').textContent = 'Je loste ' + s.right + ' van de ' + s.count + ' puzzels zelf op.' +
      (s.right === s.count ? ' Knap logisch gedacht!' : ' Puzzels die nog niet lukten, komen de volgende keer terug.');
    $('end').hidden = false;
    Promise.all(sent).then(() => send(sw && sw.evidence.complete({ score: s.right, max: s.count })));
  }

  // ---------- Antwoorden doorgeven ----------
  const ERROR_TYPE = { edge: 'botsing', notrack: 'botsing', rock: 'botsing', station: 'botsing', wrongside: 'verkeerde-kant',
    painterside: 'verkeerde-kant', splitterside: 'verkeerde-kant', wrongcolor: 'verkeerde-kleur', full: 'te-veel', missing: 'te-weinig', loop: 'te-weinig' };
  function answer(correct) {
    const s = G.series, L = G.level;
    G.answered = true;
    const input = { item: L.id, skills: [L.concept], correct: correct, response: correct ? 'opgelost' : 'oplossing bekeken',
      expected: 'opgelost', hints: G.hintUsed ? 1 : 0, ms: Date.now() - G.shownAt };
    if (!correct && G.lastError && ERROR_TYPE[G.lastError]) input.errorType = ERROR_TYPE[G.lastError];
    try { send(sw && sw.evidence.answer(input)); } catch (e) { console.warn(e); }
    if (s) {
      s.done++;
      if (correct) s.right++;
      else { s.again.push({ idx: G.levelIdx, turn: s.done + 3 }); s.noHelp = false; }
      try { sw && sw.progress(s.done, s.count); } catch (e) { /* */ }
    }
    if (correct) {
      if (progress.solved.indexOf(L.id) < 0) progress.solved.push(L.id);
      progress.missed = progress.missed.filter((id) => id !== L.id);
      milestone('eerste-rit');
      if (L.concept === 'wissels') milestone('wissel-wijs');
      if (L.concept === 'mengen' || L.concept === 'kruisen' || L.concept === 'samenvoegen') milestone('kleurenmenger');
      if (L.concept === 'verf' || L.concept === 'splitser') milestone('verf-en-splits');
    } else if (progress.missed.indexOf(L.id) < 0) progress.missed.push(L.id);
    saveProgress();
  }

  // ---------- Bediening ----------
  function setStatus(kind, word) { const el = $('status'); el.className = 'status ' + kind; $('statusWord').textContent = word; }
  function say(html) { $('message').innerHTML = html; }
  function busy() { return G.running || !!G.auto || !!G.demo; }
  function updateButtons() {
    const b = busy();
    $('btnErase').disabled = b; $('btnUndo').disabled = b || !G.undo.length; $('btnClear').disabled = b;
    $('btnHint').disabled = !!G.demo || G.fails < 1 || G.solutionShown;
    $('btnSolution').disabled = !!G.demo || !!G.auto || G.fails < 2 || G.solutionShown;
    const st = $('btnStart');
    st.disabled = !!G.auto || !!G.demo;
    if (G.running) { st.textContent = 'Terug naar de tekentafel!'; st.className = 'btn blue big'; }
    else { st.textContent = 'Start de treinen!'; st.className = 'btn green big'; }
  }
  function setErase(on) { G.eraseMode = on; $('btnErase').setAttribute('aria-pressed', on ? 'true' : 'false'); $('btnErase').textContent = on ? 'Stop gom' : 'Gom'; }
  function pushUndo(snap) { G.undo.push(snap); if (G.undo.length > 60) G.undo.shift(); updateButtons(); }

  $('btnStart').addEventListener('click', () => { sfx.button(); if (G.running) stopRun(); else startRun(); });
  $('btnErase').addEventListener('click', () => { sfx.button(); setErase(!G.eraseMode); });
  $('btnUndo').addEventListener('click', undo);
  $('btnClear').addEventListener('click', () => {
    if (busy()) return;
    const snap = G.board.snapshot(); G.board.clearAll(); pushUndo(snap); sfx.erase();
  });
  $('btnHint').addEventListener('click', () => {
    G.hintUsed = true; sfx.button();
    say('<b>Tip:</b> ' + G.level.hint);
  });
  $('btnSolution').addEventListener('click', showSolution);
  $('btnNext').addEventListener('click', () => { sfx.button(); nextPuzzle(); canvas.focus(); });
  $('speed').addEventListener('input', () => { G.tickMs = TICK_MS[Number($('speed').value) - 1]; });
  $('btnDemo').addEventListener('click', () => { $('intro').hidden = true; playDemo(G.level.concept); });
  $('btnIntroGo').addEventListener('click', () => { $('intro').hidden = true; canvas.focus(); });
  $('btnDemoSkip').addEventListener('click', endDemo);

  function undo() {
    if (busy() || !G.undo.length) return;
    G.board.restore(G.undo.pop()); sfx.erase(); updateButtons();
  }

  function showIntro(concept) {
    const c = CONCEPTS[concept];
    $('introTitle').textContent = c.title;
    $('introText').textContent = c.text;
    $('intro').hidden = false;
    $('btnIntroGo').focus();
  }

  // ---------- Treinen laten rijden ----------
  function startRun() {
    if (G.running || G.demo && !G.demo.running) return;
    G.runSnap = G.board.snapshot();
    G.sim = new E.Sim(G.board);
    G.running = true; G.finished = false; G.p = 0; G.endWait = 0; G.ghosts = []; G.effects = []; G.maxTilesVisited = 0; G.visited = {};
    setStatus('run', 'Onderweg');
    if (!G.demo) say('Kijk goed waar elke trein naartoe rijdt…');
    G.sim.step(); handleEvents();
    updateButtons();
  }
  function stopRun() {
    if (!G.running) return;
    G.running = false; G.sim = null; G.finished = false;
    G.board.restore(G.runSnap);
    G.effects = []; G.ghosts = [];
    setStatus('good', 'Goed');
    if (G.answered) { $('btnNext').hidden = false; $('btnStart').hidden = true; }
    updateButtons();
  }
  function handleEvents() {
    const sim = G.sim;
    sim.events.forEach((ev) => {
      if (ev.type === 'deliver') { sfx.deliver(); G.effects.push({ type: 'ring', x: ev.x, y: ev.y, t: 0, delay: 0.5 }); }
      if (ev.type === 'mix' || ev.type === 'collide') { sfx.mix(); G.effects.push({ type: 'spark', x: ev.x, y: ev.y, t: 0, delay: 0.4 }); }
      if (ev.type === 'paint' || ev.type === 'split') G.effects.push({ type: 'spark', x: ev.x, y: ev.y, t: 0, delay: 0.4 });
      if (ev.type === 'crash') {
        // De trein die botst verdwijnt; de andere rijden verder (zoals in OpenTrainyard).
        sfx.crash();
        const c = ev.info || {};
        if (c.nx !== undefined) G.effects.push({ type: 'boom', px: c.x + 0.5 + E.DX[c.side] * 0.5, py: c.y + 0.5 + E.DY[c.side] * 0.5, t: 0, delay: 0.5 });
        setStatus('crash', 'Gebotst!');
        if (!G.demo && sim.crashes === 1) say(explain(sim) + ' De andere treinen rijden nog even verder.');
      }
    });
    sim.trains.forEach((tr) => { G.visited[tr.x + ',' + tr.y] = 1; });
    G.maxTilesVisited = Object.keys(G.visited).length;
  }
  function finishRun() {
    G.finished = true;
    const sim = G.sim;
    if (sim.status === 'won') {
      setStatus('won', 'Opgelost!');
      sfx.win();
      G.effects.push({ type: 'win', t: 0 });
      if (G.demo) { say('Zo werkt het! Druk op <b>Nu jij!</b> om de puzzel zelf te proberen.'); updateButtons(); return; }
      if (!G.answered) answer(true);
      say(G.solutionShown ? 'Zo kon het. Deze puzzel komt straks nog eens terug, dan probeer je hem zelf.' : 'Opgelost! Alle treinen kwamen aan in het juiste station.');
      const s = G.series;
      $('btnNext').textContent = s && s.done >= s.count ? 'Bekijk je resultaat' : 'Volgende puzzel';
      $('btnNext').hidden = false; $('btnStart').hidden = true;
      $('btnNext').focus();
    } else {
      if (sim.status !== 'crashed') sfx.crash();
      setStatus('crash', sim.status === 'crashed' ? 'Gebotst!' : 'Mislukt');
      if (G.demo) { updateButtons(); return; }
      G.fails++; G.lastError = sim.reason;
      say(explain(sim) + ' Druk op <b>Terug naar de tekentafel</b> en pas je spoor aan.' +
        (G.fails === 1 ? ' Lukt het niet? Vraag een tip.' : ''));
    }
    updateButtons();
  }
  function explain(sim) {
    const c = sim.crashAt || {}, k = NAAM[c.color] || '';
    switch (sim.reason) {
      case 'edge': return 'Een ' + k + ' trein reed van het bord af. Elk spoor moet in een station eindigen.';
      case 'notrack': return 'Een ' + k + ' trein vond geen spoor. Het spoor moet aansluiten op de kant waarlangs de trein binnenrijdt.';
      case 'rock': return 'Een ' + k + ' trein botste tegen een rots. Leg je spoor rond de rots.';
      case 'station': return 'Een ' + k + ' trein reed tegen een vertrekstation. Daar kan geen trein binnen.';
      case 'wrongside': return 'Een ' + k + ' trein wilde langs de verkeerde kant een station binnen. Treinen rijden enkel binnen langs de <b>witte kant</b>.';
      case 'painterside': return 'Een ' + k + ' trein wilde langs de verkeerde kant het verfstation in. Dat kan enkel langs de twee witte kanten.';
      case 'splitterside': return 'Een ' + k + ' trein wilde langs de verkeerde kant de splitser in. Dat kan enkel langs de witte kant.';
      case 'wrongcolor': return 'Er kwam een ' + k + ' trein aan, maar dit station wacht op: ' + (c.wanted || []).map((x) => KLEUR[x]).join(', ') +
        '. Mengden er treinen die niet mochten mengen, of nam een trein de verkeerde wissel?';
      case 'full': return 'Dit station had al al zijn treinen. Er kwam er één te veel: voeg treinen samen of stuur er een naar een ander station.';
      case 'missing': return 'Alle treinen zijn weg, maar er wordt nog gewacht op: ' + (c.missing || []).map((x) => KLEUR[x]).join(', ') + '. Smolten er te veel treinen samen?';
      case 'loop': return 'De treinen blijven rondjes rijden. Zorg dat elk spoor in een station eindigt.';
      default: return 'Er liep iets mis.';
    }
  }

  // ---------- Automatisch tekenen (voorbeeld en oplossing) ----------
  function autoDraw(board, solution, done) {
    const steps = [];
    solution.forEach((s) => { if (s.toggle) steps.push({ toggle: s.toggle }); else steps.push({ cells: E.expandPath(s) }); });
    G.auto = { board: board, steps: steps, si: 0, ci: 0, timer: 0, hand: null, done: done };
    updateButtons();
  }
  function autoUpdate(dt) {
    const a = G.auto; if (!a) return;
    a.timer += dt;
    const STEP = TEST ? 20 : 140;
    while (a.timer >= STEP && G.auto) {
      a.timer -= STEP;
      const st = a.steps[a.si];
      if (!st) { G.auto = null; a.hand = null; updateButtons(); a.done(); return; }
      if (st.toggle) { a.board.toggle(st.toggle[0], st.toggle[1]); a.hand = { x: st.toggle[0], y: st.toggle[1], down: true }; sfx.toggle(); a.si++; continue; }
      const c = st.cells[a.ci];
      a.hand = { x: c[0], y: c[1], down: true };
      if (a.ci >= 2) a.board.drawPath(st.cells.slice(a.ci - 2, a.ci + 1)) && sfx.draw();
      a.ci++;
      if (a.ci >= st.cells.length) { a.si++; a.ci = 0; a.timer -= STEP * 2; }
    }
  }
  function showSolution() {
    if (G.solutionShown || G.auto) return;
    if (G.running) stopRun();
    if (!G.answered) answer(false);
    G.solutionShown = true;
    say('Kijk hoe het spoor gelegd wordt. Deze puzzel komt later in de reeks terug.');
    const snap = G.board.snapshot();
    pushUndo(snap);
    G.board.clearAll();
    autoDraw(G.board, G.level.solution, () => startRun());
  }
  function playDemo(concept) {
    const c = CONCEPTS[concept];
    G.demo = { saved: G.board, savedLevel: G.level, running: false };
    G.board = new E.Board(c.demo);
    $('demoBar').hidden = false;
    setStatus('good', 'Goed');
    say(c.text);
    updateButtons();
    autoDraw(G.board, c.demo.solution, () => { if (G.demo) { G.demo.running = true; startRun(); } });
  }
  function endDemo() {
    if (!G.demo) return;
    G.running = false; G.sim = null; G.auto = null; G.effects = []; G.ghosts = [];
    G.board = G.demo.saved; G.demo = null;
    $('demoBar').hidden = true;
    setStatus('good', 'Goed');
    say(goalText(G.level));
    updateButtons();
    canvas.focus();
  }

  // ---------- Tekenen met vinger, muis of toetsenbord ----------
  let stroke = null, lastTap = { t: 0, x: -9, y: -9 };
  function cellAt(ev) {
    const r = canvas.getBoundingClientRect();
    const px = (ev.clientX - r.left) * (G.size / r.width), py = (ev.clientY - r.top) * (G.size / r.height);
    let x = Math.floor((px - G.pad) / G.cs), y = Math.floor((py - G.pad) / G.cs);
    x = Math.max(-1, Math.min(N, x)); y = Math.max(-1, Math.min(N, y));
    return [x, y];
  }
  function beginStroke(c) {
    if (busy()) return;
    stroke = { cells: [c], snap: G.board.snapshot(), changed: false, moved: false };
    if (G.eraseMode && G.board.erase(c[0], c[1])) { stroke.changed = true; sfx.erase(); }
  }
  function extendStroke(c) {
    if (!stroke) return;
    const last = stroke.cells[stroke.cells.length - 1];
    if (last[0] === c[0] && last[1] === c[1]) return;
    let x = last[0], y = last[1];
    while (x !== c[0] || y !== c[1]) {   // tussenliggende vakjes invullen bij snel slepen
      if (Math.abs(c[0] - x) >= Math.abs(c[1] - y)) x += c[0] > x ? 1 : -1; else y += c[1] > y ? 1 : -1;
      stroke.cells.push([x, y]); stroke.moved = true;
      if (G.eraseMode) { if (G.board.erase(x, y)) { stroke.changed = true; sfx.erase(); } continue; }
      const n = stroke.cells.length;
      if (n >= 3 && G.board.drawPath(stroke.cells.slice(n - 3))) { stroke.changed = true; sfx.draw(); }
    }
  }
  function endStroke() {
    if (!stroke) return;
    if (stroke.changed) pushUndo(stroke.snap);
    else if (!stroke.moved && !G.eraseMode) {
      const c = stroke.cells[0], now = Date.now();
      if (now - lastTap.t < 380 && lastTap.x === c[0] && lastTap.y === c[1]) {   // dubbeltik: wissel omzetten
        const snap = G.board.snapshot();
        if (G.board.toggle(c[0], c[1])) { pushUndo(snap); sfx.toggle(); }
        lastTap = { t: 0, x: -9, y: -9 };
      } else lastTap = { t: now, x: c[0], y: c[1] };
    }
    stroke = null;
  }
  canvas.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* synthetisch */ }
    const c = cellAt(ev); G.cursor = { x: Math.max(0, Math.min(N - 1, c[0])), y: Math.max(0, Math.min(N - 1, c[1])) };
    beginStroke(c);
  });
  canvas.addEventListener('pointermove', (ev) => { if (stroke) extendStroke(cellAt(ev)); });
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  let kbStroke = false;
  canvas.addEventListener('keydown', (ev) => {
    const dirs = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] };
    if (dirs[ev.key]) {
      ev.preventDefault();
      const d = dirs[ev.key];
      const nx = Math.max(0, Math.min(N - 1, G.cursor.x + d[0])), ny = Math.max(0, Math.min(N - 1, G.cursor.y + d[1]));
      if (ev.shiftKey && !busy()) {
        if (!kbStroke) { beginStroke([G.cursor.x, G.cursor.y]); kbStroke = true; }
        // aan de rand mag je ook vanaf buiten het bord beginnen
        extendStroke([G.cursor.x + d[0], G.cursor.y + d[1]].map((v) => Math.max(-1, Math.min(N, v))));
      }
      G.cursor = { x: nx, y: ny };
      return;
    }
    if (ev.key === ' ' || ev.key === 't' || ev.key === 'T') {
      ev.preventDefault();
      if (busy()) return;
      const snap = G.board.snapshot();
      if (G.board.toggle(G.cursor.x, G.cursor.y)) { pushUndo(snap); sfx.toggle(); }
      return;
    }
    if (ev.key === 'Delete' || ev.key === 'Backspace') {
      ev.preventDefault();
      if (busy()) return;
      const snap = G.board.snapshot();
      if (G.board.erase(G.cursor.x, G.cursor.y)) { pushUndo(snap); sfx.erase(); }
      return;
    }
    if (ev.key === 'Enter') { ev.preventDefault(); if (!$('btnNext').hidden) $('btnNext').click(); else if (!$('btnStart').disabled) $('btnStart').click(); }
  });
  canvas.addEventListener('keyup', (ev) => { if (ev.key === 'Shift' && kbStroke) { kbStroke = false; endStroke(); } });
  document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'z' || ev.key === 'Z')) { ev.preventDefault(); undo(); }
  });

  // ---------- Tekenen op het scherm ----------
  function layout() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    const size = Math.max(160, Math.floor(Math.min(w, h)));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = size + 'px'; canvas.style.height = size + 'px';
    canvas.width = Math.round(size * dpr); canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    G.size = size; G.pad = size * 0.03; G.cs = (size - 2 * G.pad) / N;
  }
  window.addEventListener('resize', layout);

  function rr(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  const ox = (x) => G.pad + x * G.cs, oy = (y) => G.pad + y * G.cs;

  function drawTile(x, y) {
    const cs = G.cs, x0 = ox(x), y0 = oy(y);
    const g = ctx.createLinearGradient(x0, y0, x0 + cs, y0 + cs);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#f1f5f9');
    ctx.fillStyle = g; rr(x0 + 1.5, y0 + 1.5, cs - 3, cs - 3, cs * 0.08); ctx.fill();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1; ctx.stroke();
  }
  function drawPiece(x, y, a, b, bright, onDark) {
    const cs = G.cs, x0 = ox(x), y0 = oy(y);
    const pts = [];
    for (let i = 0; i <= 14; i++) pts.push(E.pathPoint(a, b, i / 14));
    ctx.lineCap = 'butt';
    ctx.strokeStyle = onDark ? '#475569' : bright ? '#c49a6c' : '#ece3d8'; ctx.lineWidth = cs * 0.07;
    [0.12, 0.37, 0.63, 0.88].forEach((t) => {
      const p = E.pathPoint(a, b, t), nx = -Math.sin(p.ang), ny = Math.cos(p.ang);
      ctx.beginPath(); ctx.moveTo(x0 + (p.x + nx * 0.22) * cs, y0 + (p.y + ny * 0.22) * cs);
      ctx.lineTo(x0 + (p.x - nx * 0.22) * cs, y0 + (p.y - ny * 0.22) * cs); ctx.stroke();
    });
    ctx.strokeStyle = onDark ? '#e2e8f0' : bright ? '#334155' : '#cbd5e1'; ctx.lineWidth = cs * 0.05;
    [0.14, -0.14].forEach((off) => {
      ctx.beginPath();
      pts.forEach((p, i) => {
        const nx = -Math.sin(p.ang), ny = Math.cos(p.ang);
        const px = x0 + (p.x + nx * off) * cs, py = y0 + (p.y + ny * off) * cs;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      });
      ctx.stroke();
    });
  }
  function drawTracks(board) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = board.track(x, y);
      if (!t.list.length) continue;
      if (t.list.length === 2 && E.shareSide(t.list[0], t.list[1])) {
        const pas = E.pieceSides(t.list[1 - t.active]), act = E.pieceSides(t.list[t.active]);
        drawPiece(x, y, pas[0], pas[1], false); drawPiece(x, y, act[0], act[1], true);
      } else t.list.forEach((k) => { const s = E.pieceSides(k); drawPiece(x, y, s[0], s[1], true); });
    }
  }
  function edgeBar(x, y, side, color) {
    const cs = G.cs, x0 = ox(x), y0 = oy(y), len = cs * 0.56, th = cs * 0.09;
    ctx.fillStyle = color;
    const c = [[0.5, 0.06], [0.94, 0.5], [0.5, 0.94], [0.06, 0.5]][side];
    if (side % 2 === 0) rr(x0 + c[0] * cs - len / 2, y0 + c[1] * cs - th / 2, len, th, th / 2);
    else rr(x0 + c[0] * cs - th / 2, y0 + c[1] * cs - len / 2, th, len, th / 2);
    ctx.fill();
  }
  function miniTrains(x, y, colors, doneCount, round) {
    const cs = G.cs, x0 = ox(x), y0 = oy(y);
    const all = colors.length + doneCount;
    const cols = all <= 1 ? 1 : all <= 4 ? 2 : 3;
    const s = cs * (cols === 1 ? 0.34 : cols === 2 ? 0.22 : 0.16), gap = s * 0.3;
    const rows = Math.ceil(all / cols);
    const w = cols * s + (cols - 1) * gap, h = rows * s + (rows - 1) * gap;
    for (let i = 0; i < all; i++) {
      const cx = x0 + (cs - w) / 2 + (i % cols) * (s + gap), cy = y0 + (cs - h) / 2 + Math.floor(i / cols) * (s + gap);
      const col = i < colors.length ? colors[i] : null;
      if (col) {
        ctx.fillStyle = HEX[col];
        ctx.shadowColor = HEX[col]; ctx.shadowBlur = cs * 0.08;
        if (round) { ctx.beginPath(); ctx.arc(cx + s / 2, cy + s / 2, s / 2, 0, 7); ctx.fill(); } else { rr(cx, cy, s, s, s * 0.22); ctx.fill(); }
        ctx.shadowBlur = 0;
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(cx + s / 2, cy + s / 2, s / 2 - 1, 0, 7); ctx.stroke();
      }
    }
  }
  function drawStation(p, sim) {
    const cs = G.cs, x0 = ox(p.x), y0 = oy(p.y), m = cs * 0.08;
    ctx.fillStyle = '#1e293b'; rr(x0 + m, y0 + m, cs - 2 * m, cs - 2 * m, cs * 0.16); ctx.fill();
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = Math.max(1.5, cs * 0.035); ctx.stroke();
    if (p.t === 'O') {
      // plusteken = vertrekstation
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = cs * 0.12;
      ctx.beginPath(); ctx.moveTo(x0 + cs * 0.5, y0 + cs * 0.25); ctx.lineTo(x0 + cs * 0.5, y0 + cs * 0.75);
      ctx.moveTo(x0 + cs * 0.25, y0 + cs * 0.5); ctx.lineTo(x0 + cs * 0.75, y0 + cs * 0.5); ctx.stroke();
      const o = sim && sim.outlets.find((q) => q.x === p.x && q.y === p.y);
      miniTrains(p.x, p.y, o ? o.queue : p.trains, 0, false);
      // uitgang met pijltje
      edgeBar(p.x, p.y, p.dir, '#ffffff');
      const c = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]][p.dir], dx = E.DX[p.dir], dy = E.DY[p.dir];
      ctx.fillStyle = '#ffffff'; ctx.beginPath();
      const tx = x0 + c[0] * cs + dx * cs * 0.04, ty = y0 + c[1] * cs + dy * cs * 0.04, w = cs * 0.1;
      ctx.moveTo(tx + dx * w, ty + dy * w); ctx.lineTo(tx - dy * w, ty + dx * w); ctx.lineTo(tx + dy * w, ty - dx * w); ctx.fill();
    } else {
      // cirkel = aankomststation
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = cs * 0.07;
      ctx.beginPath(); ctx.arc(x0 + cs / 2, y0 + cs / 2, cs * 0.27, 0, 7); ctx.stroke();
      const g = sim && sim.goalAt(p.x, p.y);
      const left = g ? g.remaining : p.trains;
      miniTrains(p.x, p.y, left, p.trains.length - left.length, true);
      p.sides.forEach((s) => edgeBar(p.x, p.y, s, '#ffffff'));
    }
  }
  function darkBlock(x, y) {
    const cs = G.cs, m = cs * 0.08;
    ctx.fillStyle = '#1e293b'; rr(ox(x) + m, oy(y) + m, cs - 2 * m, cs - 2 * m, cs * 0.16); ctx.fill();
  }
  function drawRock(p) {
    const cs = G.cs, cx = ox(p.x) + cs / 2, cy = oy(p.y) + cs / 2;
    const pts = [[-0.32, 0.18], [-0.26, -0.14], [-0.06, -0.3], [0.2, -0.24], [0.33, 0.02], [0.26, 0.26], [-0.02, 0.32]];
    ctx.fillStyle = '#94a3b8'; ctx.beginPath();
    pts.forEach((q, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, cx + q[0] * cs, cy + q[1] * cs)); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = cs * 0.04; ctx.stroke();
    ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); ctx.ellipse(cx - cs * 0.08, cy - cs * 0.1, cs * 0.1, cs * 0.06, -0.5, 0, 7); ctx.fill();
  }
  function drawPainter(p) {
    const cs = G.cs, cx = ox(p.x) + cs / 2, cy = oy(p.y) + cs / 2;
    darkBlock(p.x, p.y);
    drawPiece(p.x, p.y, p.sides[0], p.sides[1], true, true);
    ctx.fillStyle = HEX[p.color]; ctx.shadowColor = HEX[p.color]; ctx.shadowBlur = cs * 0.15;
    ctx.beginPath(); ctx.arc(cx, cy, cs * 0.2, 0, 7); ctx.fill();
    [[0.17, 0.12], [-0.16, 0.14], [0.05, -0.2], [-0.12, -0.14]].forEach((d) => { ctx.beginPath(); ctx.arc(cx + d[0] * cs, cy + d[1] * cs, cs * 0.07, 0, 7); ctx.fill(); });
    ctx.shadowBlur = 0;
    p.sides.forEach((s) => edgeBar(p.x, p.y, s, '#ffffff'));
  }
  function drawSplitter(p) {
    const cs = G.cs, cx = ox(p.x) + cs / 2, cy = oy(p.y) + cs / 2;
    const d = E.opp(p.side);
    darkBlock(p.x, p.y);
    drawPiece(p.x, p.y, p.side, (d + 3) % 4, true, true); drawPiece(p.x, p.y, p.side, (d + 1) % 4, true, true);
    ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = cs * 0.035;
    ctx.beginPath(); ctx.moveTo(cx, cy - cs * 0.16); ctx.lineTo(cx + cs * 0.16, cy); ctx.lineTo(cx, cy + cs * 0.16); ctx.lineTo(cx - cs * 0.16, cy); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(cx, cy, cs * 0.05, 0, 7); ctx.fill();
    edgeBar(p.x, p.y, p.side, '#ffffff');
  }
  function drawTrain(px, py, ang, color, alpha) {
    const cs = G.cs, L = cs * 0.46, W = cs * 0.3;
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.translate(px, py); ctx.rotate(ang);
    ctx.shadowColor = 'rgba(15,23,42,0.35)'; ctx.shadowBlur = cs * 0.12; ctx.shadowOffsetY = cs * 0.04;
    ctx.fillStyle = HEX[color]; rr(-L / 2, -W / 2, L, W, W * 0.35); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(15,23,42,0.45)'; ctx.lineWidth = cs * 0.03; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; rr(-L * 0.32, -W * 0.3, L * 0.5, W * 0.22, W * 0.1); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; rr(L * 0.2, -W * 0.28, L * 0.16, W * 0.56, W * 0.08); ctx.fill();
    ctx.restore();
  }
  function trainPos(m, t) {
    const a = m.kind === 'outlet' ? -1 : m.entry;
    const p = E.pathPoint(a, m.exit, t);
    return { x: ox(m.x) + p.x * G.cs, y: oy(m.y) + p.y * G.cs, ang: p.ang };
  }
  function drawMovers() {
    const sim = G.sim; if (!sim) return;
    const t = Math.min(1, G.p);
    G.ghosts.forEach((m) => {   // treinen die het station binnenrijden
      const nx = m.x + E.DX[m.exit], ny = m.y + E.DY[m.exit];
      const p = E.pathPoint(E.opp(m.exit), -1, Math.min(1, t));
      drawTrain(ox(nx) + p.x * G.cs, oy(ny) + p.y * G.cs, p.ang, m.colorAfter || m.color, 1 - t);
    });
    (sim.allMovers || sim.movers).forEach((m) => {
      if (m.merged && t > 0.5) return;
      const pos = trainPos(m, t);
      const col = t >= 1 && m.colorAfter ? m.colorAfter : (t < m.at ? m.color0 : m.color);
      drawTrain(pos.x, pos.y, pos.ang, col, 1);
    });
  }
  function drawEffects(dt) {
    const cs = G.cs;
    G.effects = G.effects.filter((e) => {
      if (e.delay > 0) { e.delay -= dt / G.tickMs; return true; }
      e.t += dt / 1000;
      if (e.type === 'ring') {
        const cx = ox(e.x) + cs / 2, cy = oy(e.y) + cs / 2;
        ctx.strokeStyle = 'rgba(22,163,74,' + Math.max(0, 1 - e.t * 2) + ')'; ctx.lineWidth = cs * 0.06;
        ctx.beginPath(); ctx.arc(cx, cy, cs * (0.3 + e.t), 0, 7); ctx.stroke();
        return e.t < 0.5;
      }
      if (e.type === 'spark') {
        const cx = ox(e.x) + cs / 2, cy = oy(e.y) + cs / 2;
        ctx.fillStyle = 'rgba(245,158,11,' + Math.max(0, 1 - e.t * 2.5) + ')';
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * cs * (0.1 + e.t), cy + Math.sin(a) * cs * (0.1 + e.t), cs * 0.04, 0, 7); ctx.fill(); }
        return e.t < 0.4;
      }
      if (e.type === 'boom') {
        const cx = G.pad + e.px * cs, cy = G.pad + e.py * cs, k = Math.min(1, e.t * 3);
        const r = cs * (0.25 + 0.35 * k);
        ctx.fillStyle = 'rgba(255,150,40,0.85)'; star(cx, cy, r, r * 0.45, 10); ctx.fill();
        ctx.fillStyle = 'rgba(255,235,120,0.95)'; star(cx, cy, r * 0.6, r * 0.28, 10); ctx.fill();
        ctx.fillStyle = 'rgba(100,116,139,' + Math.max(0, 0.5 - e.t * 0.25) + ')';
        for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(cx + Math.cos(i * 1.3) * cs * 0.3, cy - cs * 0.2 - e.t * cs * 0.4 * (1 + i * 0.2), cs * 0.12, 0, 7); ctx.fill(); }
        return true;   // blijft staan tot terug naar de tekentafel
      }
      if (e.type === 'win') {
        const a = Math.min(1, e.t * 3);
        ctx.save(); ctx.globalAlpha = a;
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.shadowColor = 'rgba(15,23,42,0.18)'; ctx.shadowBlur = 24;
        rr(G.size * 0.12, G.size * 0.4, G.size * 0.76, G.size * 0.2, G.size * 0.05); ctx.fill(); ctx.shadowBlur = 0;
        ctx.font = '800 ' + Math.round(G.size * 0.085) + 'px Inter,"Segoe UI",system-ui,sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#16a34a';
        ctx.fillText('OPGELOST!', G.size / 2, G.size / 2 + G.size * 0.01);
        ctx.restore();
        return true;
      }
      return false;
    });
  }
  function star(cx, cy, r1, r2, n) {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) { const r = i % 2 ? r2 : r1, a = i * Math.PI / n; (i ? ctx.lineTo : ctx.moveTo).call(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    ctx.closePath();
  }
  function render(dt) {
    const size = G.size, cs = G.cs;
    ctx.clearRect(0, 0, size, size);
    const bg = ctx.createLinearGradient(0, 0, 0, size);
    bg.addColorStop(0, '#dbe4ef'); bg.addColorStop(1, '#cfd9e6');
    ctx.fillStyle = bg; rr(0, 0, size, size, size * 0.035); ctx.fill();
    const board = G.board; if (!board) return;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) drawTile(x, y);
    drawTracks(board);
    board.cells.forEach((p) => {
      if (!p) return;
      if (p.t === 'R') drawRock(p); else if (p.t === 'P') drawPainter(p); else if (p.t === 'S') drawSplitter(p);
    });
    if (G.running) drawMovers();
    board.cells.forEach((p) => { if (p && (p.t === 'O' || p.t === 'G')) drawStation(p, G.running ? G.sim : null); });
    // toetsenbord-cursor
    if (document.activeElement === canvas && !busy()) {
      ctx.setLineDash([cs * 0.12, cs * 0.08]); ctx.strokeStyle = '#6366f1'; ctx.lineWidth = 2.5;
      rr(ox(G.cursor.x) + 3, oy(G.cursor.y) + 3, cs - 6, cs - 6, cs * 0.1); ctx.stroke(); ctx.setLineDash([]);
    }
    if (G.auto && G.auto.hand) {
      const h = G.auto.hand, hx = ox(h.x) + cs / 2, hy = oy(h.y) + cs / 2;
      ctx.fillStyle = 'rgba(99,102,241,0.25)'; ctx.beginPath(); ctx.arc(hx, hy, cs * 0.16, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(99,102,241,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, cs * 0.26, 0, 7); ctx.stroke();
    }
    drawEffects(dt);
  }

  // ---------- Hoofdlus ----------
  let lastT = 0;
  function frame(now) {
    const dt = TEST || SHOT ? 16 : Math.min(100, now - (lastT || now));
    lastT = now;
    if (!G.frozen) {
      autoUpdate(dt);
      if (G.running && G.sim) {
        const tick = TEST ? (ALL ? 12 : 70) : G.tickMs;
        if (!G.finished) {
          G.p += dt / tick;
          if (G.p >= 1) {
            if (G.sim.status !== 'running') {
              G.p = 1;
              if (G.sim.status === 'won' && G.endWait < 1) { G.ghosts = G.sim.movers.filter((m) => m.intoGoal); G.sim.allMovers = []; G.endWait = 1; G.p = 0; }
              else finishRun();
            } else {
              G.ghosts = G.sim.movers.filter((m) => m.intoGoal);
              G.sim.step(); G.p -= 1; handleEvents();
            }
          }
        }
      }
      if (SHOT && G.shotAt && G.sim && G.sim.tick >= G.shotAt && G.p >= 0.45 && !G.frozen) {
        G.frozen = true;
        render(0);
        // Een stilstaand beeld van het bord, zodat een schermafdruk zonder venster het zeker meeneemt.
        const img = new Image();
        img.src = canvas.toDataURL('image/png');
        img.style.width = canvas.style.width; img.style.height = canvas.style.height; img.style.borderRadius = '0.6rem';
        canvas.replaceWith(img);
      }
      if (SHOT && params.has('dbg') && G.sim) $('selftest-result').textContent = JSON.stringify({ tick: G.sim.tick, p: G.p, running: G.running, frozen: G.frozen, n: (G.sim.allMovers || []).length, pos: (G.sim.allMovers || []).map((m) => trainPos(m, Math.min(1, G.p))), size: G.size, cs: G.cs });
    }
    render(dt);
    if (G.stopLoop) return;   // zelftest klaar: de browser mag stoppen
    if (TIMER) setTimeout(() => frame(performance.now()), 16); else requestAnimationFrame(frame);
  }

  // ---------- Menu ----------
  function buildMenu() {
    $('menuArt').innerHTML = kawaiiArt();
    const box = $('niveaus'); box.innerHTML = '';
    Object.keys(LV.NIVEAUS).forEach((k) => {
      const n = LV.NIVEAUS[k];
      const ids = LEVELS.slice(n.from, n.from + n.count).map((l) => l.id);
      const solved = ids.filter((id) => progress.solved.indexOf(id) >= 0).length;
      const b = document.createElement('button');
      b.className = 'btn ' + ['green', 'blue', 'purple'][Object.keys(LV.NIVEAUS).indexOf(k) % 3];
      b.innerHTML = n.label + '<small>puzzels ' + (n.from + 1) + '–' + (n.from + ids.length) + ' · ' + solved + ' opgelost</small>';
      b.addEventListener('click', () => { sfx.button(); startSeries(k, G.defaultCount || 8); });
      box.appendChild(b);
    });
    $('menu').hidden = false;
    box.querySelector('button').focus();
  }
  function kawaiiArt() {
    return '<rect width="960" height="360" rx="24" fill="#ffe1ef"/>' +
      '<g fill="#fff"><circle cx="150" cy="80" r="34"/><circle cx="192" cy="66" r="44"/><circle cx="236" cy="84" r="30"/><rect x="128" y="80" width="126" height="34" rx="17"/>' +
      '<circle cx="770" cy="70" r="30"/><circle cx="810" cy="58" r="38"/><circle cx="848" cy="74" r="26"/><rect x="752" y="70" width="114" height="30" rx="15"/></g>' +
      '<g fill="#ffd34d"><path d="M80 200 l8 20 20 8 -20 8 -8 20 -8 -20 -20 -8 20 -8z"/><path d="M890 180 l7 16 16 7 -16 7 -7 16 -7 -16 -16 -7 16 -7z"/></g>' +
      '<rect y="300" width="960" height="60" fill="#c8f0dc"/><rect y="296" width="960" height="8" rx="4" fill="#9aa7c7"/>' +
      '<g><rect x="150" y="200" width="90" height="80" rx="24" fill="#ff6b6b"/><rect x="260" y="200" width="90" height="80" rx="24" fill="#ffd43b"/><rect x="370" y="200" width="90" height="80" rx="24" fill="#4dabf7"/>' +
      '<g fill="#4a2f3a"><circle cx="182" cy="236" r="5"/><circle cx="208" cy="236" r="5"/><circle cx="292" cy="236" r="5"/><circle cx="318" cy="236" r="5"/><circle cx="402" cy="236" r="5"/><circle cx="428" cy="236" r="5"/></g>' +
      '<g fill="#6b5b95"><circle cx="172" cy="286" r="13"/><circle cx="218" cy="286" r="13"/><circle cx="282" cy="286" r="13"/><circle cx="328" cy="286" r="13"/><circle cx="392" cy="286" r="13"/><circle cx="438" cy="286" r="13"/></g></g>' +
      '<g><circle cx="560" cy="70" r="22" fill="#fff"/><circle cx="588" cy="44" r="28" fill="#fff"/>' +
      '<rect x="540" y="96" width="48" height="70" rx="16" fill="#8ad4ff"/><rect x="660" y="90" width="170" height="70" rx="24" fill="#ff7096"/>' +
      '<rect x="480" y="140" width="360" height="150" rx="60" fill="#ff9eb8"/><rect x="680" y="160" width="120" height="56" rx="18" fill="#fff4fa"/>' +
      '<g fill="#3d2533"><ellipse cx="565" cy="212" rx="19" ry="23"/><ellipse cx="645" cy="212" rx="19" ry="23"/></g>' +
      '<g fill="#fff"><circle cx="572" cy="203" r="7"/><circle cx="652" cy="203" r="7"/></g>' +
      '<g fill="#ff5c8a" opacity="0.55"><ellipse cx="535" cy="244" rx="19" ry="10"/><ellipse cx="675" cy="244" rx="19" ry="10"/></g>' +
      '<path d="M592 238 q13 15 26 0" fill="none" stroke="#3d2533" stroke-width="5" stroke-linecap="round"/>' +
      '<g fill="#7c6cf0"><circle cx="545" cy="292" r="28"/><circle cx="660" cy="292" r="28"/><circle cx="775" cy="292" r="28"/></g>' +
      '<g fill="#d6d0ff"><circle cx="545" cy="292" r="11"/><circle cx="660" cy="292" r="11"/><circle cx="775" cy="292" r="11"/></g></g>';
  }

  // ---------- Zelftest en schermafdruk ----------
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function firePointer(type, cell) {
    const r = canvas.getBoundingClientRect(), k = r.width / G.size;
    const x = r.left + (G.pad + (cell[0] + 0.5) * G.cs) * k, y = r.top + (G.pad + (cell[1] + 0.5) * G.cs) * k;
    canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
  }
  async function selfTest() {
    const steps = [];
    try {
      // Zoals een leerling: niveau kiezen, uitleg wegklikken, spoor slepen, treinen starten.
      document.querySelector('#niveaus button').click();
      await wait(50);
      if (!$('intro').hidden) $('btnIntroGo').click();
      const L = LEVELS[G.levelIdx];
      let drawnTiles = 0;
      for (const line of L.solution) {
        const cells = E.expandPath(line);
        firePointer('pointerdown', cells[0]);
        for (let i = 1; i < cells.length; i++) { firePointer('pointermove', cells[i]); await wait(5); }
        firePointer('pointerup', cells[cells.length - 1]);
      }
      drawnTiles = G.board.tracks.filter((t) => t.list.length).length;
      $('btnStart').click();
      const seen = {};
      let positions = 0;
      for (let i = 0; i < 400 && !G.finished; i++) {
        await wait(20);
        if (G.sim) (G.sim.allMovers || []).forEach((m) => { const k = m.x + ',' + m.y; if (!seen[k]) { seen[k] = 1; positions++; } });
      }
      const status = G.sim ? G.sim.status : 'none';
      steps.push({ step: 'move', passed: positions >= 3, detail: 'de trein reed over ' + positions + ' vakjes van het bord' });
      steps.push({ step: 'act', passed: drawnTiles > 0 && status === 'won',
        detail: drawnTiles + ' vakjes spoor gesleept; treinen gestart; puzzel "' + L.name + '" eindigde als ' + status + ', ' + (G.sim ? G.sim.delivered : 0) + ' trein(en) afgeleverd' });
      // Wat er op het scherm staat
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = {};
      for (let i = 0; i < img.length; i += 4 * 97) colors[(img[i] >> 4) + ',' + (img[i + 1] >> 4) + ',' + (img[i + 2] >> 4)] = 1;
      const hud = { naam: $('levelName').textContent, teller: $('levelNo').textContent, status: $('statusWord').textContent, knop: $('btnNext').hidden ? $('btnStart').textContent : $('btnNext').textContent };
      const hudOk = hud.naam && hud.teller && hud.status && hud.knop && Object.keys(colors).length > 10;
      steps.push({ step: 'hud', passed: !!hudOk, detail: 'puzzelnaam "' + hud.naam + '", "' + hud.teller + '", status "' + hud.status + '", knop "' + hud.knop + '", bord met ' + Object.keys(colors).length + ' kleurtinten getekend' });
    } catch (e) {
      steps.push({ step: 'error', passed: false, detail: String(e && e.stack || e) });
    }
    const out = $('selftest-result');
    out.textContent = JSON.stringify({ version: 1, steps: steps });
    document.title = 'SELFTEST-DONE';
  }
  // Elke puzzel spelen zoals een leerling: de oplossing met de "vinger" slepen (pointer-events op het bord),
  // wissels omzetten met een dubbeltik, op Start drukken en wachten tot de rit klaar is.
  async function playAll() {
    const steps = [];
    for (let idx = 0; idx < LEVELS.length; idx++) {
      const L = LEVELS[idx];
      try {
        G.series = null;
        G.seen[L.concept] = true;
        loadPuzzle(idx, false);
        $('intro').hidden = true;
        lastTap = { t: 0, x: -9, y: -9 };
        for (const st of L.solution) {
          if (st.toggle) {
            for (let k = 0; k < 2; k++) { firePointer('pointerdown', st.toggle); firePointer('pointerup', st.toggle); await wait(40); }
            await wait(450);
            continue;
          }
          const cells = E.expandPath(st);
          firePointer('pointerdown', cells[0]);
          for (let i = 1; i < cells.length; i++) { firePointer('pointermove', cells[i]); await wait(3); }
          firePointer('pointerup', cells[cells.length - 1]);
          await wait(20);
        }
        const ref = new E.Board(L); ref.applySolution(L.solution);
        const same = JSON.stringify(ref.snapshot()) === JSON.stringify(G.board.snapshot());
        const tiles = G.board.tracks.filter((t) => t.list.length).length;
        $('btnStart').click();
        for (let i = 0; i < 4000 && !G.finished; i++) await wait(20);
        const status = G.sim ? G.sim.status : 'none';
        const shown = $('statusWord').textContent, next = !$('btnNext').hidden;
        steps.push({ step: L.id, passed: same && status === 'won' && next,
          detail: (idx + 1) + ' "' + L.name + '": ' + tiles + ' vakjes gesleept' + (same ? '' : ' (ANDERS dan de oplossing!)') + ', ' +
            (G.sim ? G.sim.tick : 0) + ' tikken, ' + (G.sim ? G.sim.delivered : 0) + ' treinen afgeleverd, eindigde als ' + status + ', scherm: "' + shown + '"' + (next ? ', knop Volgende' : '') });
      } catch (e) {
        steps.push({ step: L.id, passed: false, detail: String(e && e.stack || e) });
      }
    }
    $('selftest-result').textContent = JSON.stringify({ version: 1, steps: steps });
    document.title = 'SELFTEST-DONE';
    G.stopLoop = true;
  }
  function screenshotScene() {
    let idx = levelIndex(params.get('level') || '');
    if (idx < 0) idx = Math.max(0, LEVELS.findIndex((l) => l.concept === 'kruisen'));
    G.series = { order: [idx], pos: 1, count: 6, done: 2, right: 2, again: [], noHelp: true };
    G.seen[LEVELS[idx].concept] = true;
    loadPuzzle(idx, false);
    G.board.applySolution(LEVELS[idx].solution);
    $('speed').value = 3; G.tickMs = TICK_MS[2];
    startRun();
    G.shotAt = Number(params.get('at')) || 4;
  }

  // ---------- Start ----------
  async function boot() {
    layout();
    if (window.Schoolwijs) { try { sw = await window.Schoolwijs.connect(); } catch (e) { console.warn(e); sw = null; } }
    await loadProgress();
    layout();
    if (TIMER) frame(performance.now()); else requestAnimationFrame(frame);
    if (SHOT) { screenshotScene(); return; }
    if (ALL) { playAll(); return; }
    if (TEST) { buildMenu(); selfTest(); return; }
    const st = (sw && sw.context && sw.context.settings) || {};
    const count = Number(st.count) || 8;
    G.defaultCount = count;
    if (sw && sw.context && sw.context.assignment) startSeries(st.niveau || Object.keys(LV.NIVEAUS)[0], count);
    else buildMenu();
    try { sw && sw.ready(); } catch (e) { /* */ }
  }
  boot();
})();
