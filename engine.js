/* Spoorpuzzel-motor: bord, sporen tekenen en de treinsimulatie.
   Werkt in de browser (window.Engine) en in Node (module.exports) voor de tests.
   Spelregels geïnspireerd op Trainyard; details zoals in OpenTrainyard (github.com/micoloth/OpenTrainyard, CC0). */
(function (root) {
  'use strict';

  var SIZE = 7;                      // 7 x 7 vakjes
  var DX = [0, 1, 0, -1];            // zijden: 0 boven, 1 rechts, 2 onder, 3 links
  var DY = [-1, 0, 1, 0];
  var MAX_TICKS = 300;

  var COLORS = ['red', 'yellow', 'blue', 'orange', 'green', 'purple', 'brown'];

  function opp(s) { return (s + 2) % 4; }

  // Mengen: enkel primaire kleuren mengen; al de rest wordt bruin.
  function mix2(a, b) {
    if (a === b) return a;
    var k = [a, b].sort().join('+');
    if (k === 'red+yellow') return 'orange';
    if (k === 'blue+red') return 'purple';
    if (k === 'blue+yellow') return 'green';
    return 'brown';
  }
  function mixAll(list) {
    var c = list[0];
    for (var i = 1; i < list.length; i++) c = mix2(c, list[i]);
    return c;
  }

  // Splitser: secundaire kleur -> links / rechts (gezien vanuit de rijrichting).
  var SPLIT = {
    purple: ['blue', 'red'],
    green: ['blue', 'yellow'],
    orange: ['yellow', 'red']
  };
  function splitColors(c) { return SPLIT[c] ? SPLIT[c].slice() : [c, c]; }

  function pieceKey(a, b) { return a < b ? a + '-' + b : b + '-' + a; }
  function pieceSides(k) { return [Number(k[0]), Number(k[2])]; }
  function pieceHas(k, s) { var p = pieceSides(k); return p[0] === s || p[1] === s; }
  function pieceOther(k, s) { var p = pieceSides(k); return p[0] === s ? p[1] : p[0]; }
  function shareSide(a, b) {
    var p = pieceSides(a), q = pieceSides(b);
    return p[0] === q[0] || p[0] === q[1] || p[1] === q[0] || p[1] === q[1];
  }

  function inGrid(x, y) { return x >= 0 && y >= 0 && x < SIZE && y < SIZE; }

  // ---------- Bord ----------
  function Board(level) {
    this.level = level;
    this.cells = [];             // vaste stukken: outlet, goal, rock, painter, splitter
    this.tracks = [];            // per vakje { list: [stukken], active: index }
    for (var i = 0; i < SIZE * SIZE; i++) { this.cells.push(null); this.tracks.push({ list: [], active: 0 }); }
    var self = this;
    (level.pieces || []).forEach(function (p) { self.cells[p.y * SIZE + p.x] = p; });
  }
  Board.prototype.cell = function (x, y) { return inGrid(x, y) ? this.cells[y * SIZE + x] : null; };
  Board.prototype.track = function (x, y) { return this.tracks[y * SIZE + x]; };
  Board.prototype.canDraw = function (x, y) { return inGrid(x, y) && !this.cells[y * SIZE + x]; };
  Board.prototype.snapshot = function () {
    return this.tracks.map(function (t) { return { list: t.list.slice(), active: t.active }; });
  };
  Board.prototype.restore = function (snap) {
    this.tracks = snap.map(function (t) { return { list: t.list.slice(), active: t.active }; });
  };
  Board.prototype.isSwitch = function (x, y) {
    var t = this.track(x, y);
    return t.list.length === 2 && shareSide(t.list[0], t.list[1]);
  };
  // Een vakje houdt hoogstens TWEE stukken spoor.
  Board.prototype.addPiece = function (x, y, a, b) {
    if (!this.canDraw(x, y) || a === b) return false;
    var p = pieceKey(a, b), t = this.track(x, y);
    if (t.list.length === 0) { t.list = [p]; t.active = 0; return true; }
    if (t.list.length === 1) {
      if (t.list[0] === p) return false;
      t.list = [t.list[0], p]; t.active = 1; return true;
    }
    if (t.list[t.active] === p) { t.list = [p]; t.active = 0; return true; }   // twee keer hetzelfde: weer één stuk
    if (t.list[1 - t.active] === p) { t.active = 1 - t.active; return true; } // overtekenen zet de wissel om
    t.list = [t.list[t.active], p]; t.active = 1; return true;               // oudste stuk valt weg
  };
  Board.prototype.erase = function (x, y) {
    if (!this.canDraw(x, y)) return false;
    var t = this.track(x, y);
    if (!t.list.length) return false;
    t.list = []; t.active = 0; return true;
  };
  Board.prototype.toggle = function (x, y) {
    if (!inGrid(x, y) || !this.isSwitch(x, y)) return false;
    var t = this.track(x, y); t.active = 1 - t.active; return true;
  };
  Board.prototype.clearAll = function () {
    this.tracks.forEach(function (t) { t.list = []; t.active = 0; });
  };
  // Welk stuk neemt een trein die langs zijde s binnenrijdt? Eerst het ACTIEVE spoor.
  Board.prototype.route = function (x, y, s) {
    var t = this.track(x, y);
    if (!t.list.length) return null;
    if (t.list.length === 2 && shareSide(t.list[0], t.list[1])) {
      if (pieceHas(t.list[t.active], s)) return { piece: t.list[t.active], sw: true };
      if (pieceHas(t.list[1 - t.active], s)) return { piece: t.list[1 - t.active], sw: true };
      return null;
    }
    for (var i = 0; i < t.list.length; i++) if (pieceHas(t.list[i], s)) return { piece: t.list[i], sw: false };
    return null;
  };

  // Teken een lijn door vakjes (zoals een vinger over het scherm sleept).
  // cells: [[x,y], ...] buren van elkaar (mag buiten het bord beginnen of eindigen).
  Board.prototype.drawPath = function (cells) {
    var changed = false;
    for (var i = 1; i < cells.length - 1; i++) {
      var p = cells[i - 1], c = cells[i], n = cells[i + 1];
      var a = sideToward(c, p), b = sideToward(c, n);
      if (a < 0 || b < 0) continue;
      if (this.addPiece(c[0], c[1], a, b)) changed = true;
    }
    return changed;
  };
  function sideToward(c, o) {
    for (var s = 0; s < 4; s++) if (c[0] + DX[s] === o[0] && c[1] + DY[s] === o[1]) return s;
    return -1;
  }
  // Hoekpunten -> alle tussenliggende vakjes.
  function expandPath(points) {
    var out = [points[0].slice()];
    for (var i = 1; i < points.length; i++) {
      var a = out[out.length - 1], b = points[i];
      var x = a[0], y = a[1];
      while (x !== b[0] || y !== b[1]) {
        if (x !== b[0]) x += b[0] > x ? 1 : -1; else y += b[1] > y ? 1 : -1;
        out.push([x, y]);
      }
    }
    return out;
  }
  // Oplossing toepassen: lijnen (hoekpunten) of { toggle: [x,y] }.
  Board.prototype.applySolution = function (sol) {
    var self = this;
    sol.forEach(function (step) {
      if (step.toggle) self.toggle(step.toggle[0], step.toggle[1]);
      else self.drawPath(expandPath(step));
    });
  };

  // ---------- Simulatie ----------
  function Sim(board) {
    this.board = board;
    this.tick = 0;
    this.trains = [];          // { id, x, y, entry, color } : staat op de rand 'entry' van vakje (x,y)
    this.movers = [];          // wat er tijdens de laatste tik bewoog (voor de tekening)
    this.status = 'running';   // running | won | crashed | failed
    this.reason = null;
    this.crashAt = null;
    this.nextId = 1;
    this.delivered = 0;
    this.outlets = [];
    this.goals = [];
    this.events = [];
    var self = this;
    board.cells.forEach(function (c) {
      if (!c) return;
      if (c.t === 'O') self.outlets.push({ x: c.x, y: c.y, dir: c.dir, queue: c.trains.slice(), total: c.trains.length });
      if (c.t === 'G') self.goals.push({ x: c.x, y: c.y, sides: c.sides.slice(), remaining: c.trains.slice(), total: c.trains.length });
    });
  }
  Sim.prototype.goalAt = function (x, y) {
    for (var i = 0; i < this.goals.length; i++) if (this.goals[i].x === x && this.goals[i].y === y) return this.goals[i];
    return null;
  };
  // Een botsing haalt die ene trein weg; de andere rijden verder, maar winnen kan niet meer
  // (OpenTrainyard simulator.rs check_crashed / check_arrived; logic.rs RunningState::Crashed).
  Sim.prototype.fail = function (reason, info) {
    this.crashes = (this.crashes || 0) + 1;
    this.events.push({ type: 'crash', reason: reason, info: info });
    if (this.crashed) return;
    this.crashed = true;
    this.reason = reason;
    this.crashAt = info;
  };
  Sim.prototype.step = function () {
    if (this.status !== 'running') return;
    var b = this.board, self = this;
    this.tick++;
    this.events = [];
    var movers = [];

    // 1. Elke trein kiest zijn weg door het vakje waar hij binnenrijdt.
    var switchUse = {};
    this.trains.forEach(function (tr) {
      var cell = b.cell(tr.x, tr.y);
      if (cell && cell.t === 'P') {
        movers.push({ src: [tr.id], x: tr.x, y: tr.y, entry: tr.entry, exit: cell.sides[0] === tr.entry ? cell.sides[1] : cell.sides[0],
          color0: tr.color, color: cell.color, at: 0.5, kind: 'painter' });
        if (tr.color !== cell.color) self.events.push({ type: 'paint', x: tr.x, y: tr.y });
      } else if (cell && cell.t === 'S') {
        var d = opp(tr.entry);                    // rijrichting
        var cs = splitColors(tr.color);
        movers.push({ src: [tr.id], x: tr.x, y: tr.y, entry: tr.entry, exit: (d + 3) % 4, color0: tr.color, color: cs[0], at: 0.5, kind: 'split' });
        movers.push({ src: [tr.id], x: tr.x, y: tr.y, entry: tr.entry, exit: (d + 1) % 4, color0: tr.color, color: cs[1], at: 0.5, kind: 'split' });
        self.events.push({ type: 'split', x: tr.x, y: tr.y });
      } else {
        var r = b.route(tr.x, tr.y, tr.entry);
        if (!r) { self.fail('notrack', { x: tr.x, y: tr.y, side: tr.entry, color: tr.color }); return; }
        if (r.sw) { var k = tr.y * SIZE + tr.x; switchUse[k] = (switchUse[k] || 0) + 1; }
        movers.push({ src: [tr.id], x: tr.x, y: tr.y, entry: tr.entry, exit: pieceOther(r.piece, tr.entry), color0: tr.color, color: tr.color, at: 0.5, kind: 'track' });
      }
    });
    // Vertrekstations sturen elke tik één trein uit.
    this.outlets.forEach(function (o) {
      if (!o.queue.length) return;
      var c = o.queue.shift();
      movers.push({ src: ['o' + o.x + o.y], x: o.x, y: o.y, entry: -1, exit: o.dir, color0: c, color: c, at: 0, kind: 'outlet' });
    });

    // 2. Treinen die tegelijk in hetzelfde vakje zijn (OpenTrainyard simulator.rs):
    //    - botsen in het midden (check_center_colliding): enkel op HETZELFDE stuk spoor of op een
    //      kruising (+); twee treinen mengen, drie of meer worden bruin;
    //    - samenvoegen (check_merges): wie langs dezelfde kant buitenrijdt, wordt één trein met de gemengde kleur.
    var byTile = {};
    movers.forEach(function (m) { if (m.kind !== 'outlet') (byTile[m.y * SIZE + m.x] = byTile[m.y * SIZE + m.x] || []).push(m); });
    var removed = [];
    function straight(m) { return opp(m.entry) === m.exit; }
    function collide(a, b) {
      if (a.src.join(',') === b.src.join(',') || a.entry === b.entry) return false;
      if (a.kind !== 'track' || b.kind !== 'track') return false;
      if (pieceKey(a.entry, a.exit) === pieceKey(b.entry, b.exit)) return true;          // zelfde stuk, tegen elkaar in
      return straight(a) && straight(b) && (a.entry % 2) !== (b.entry % 2);             // kruising: | en —
    }
    Object.keys(byTile).forEach(function (k) {
      var g = byTile[k];
      if (g.length < 2) return;
      var groupOf = g.map(function (_, i) { return i; });
      function root(i) { while (groupOf[i] !== i) i = groupOf[i]; return i; }
      for (var i = 0; i < g.length; i++) for (var j = i + 1; j < g.length; j++) if (collide(g[i], g[j])) groupOf[root(j)] = root(i);
      var groups = {};
      g.forEach(function (m, i) { (groups[root(i)] = groups[root(i)] || []).push(m); });
      var mixedHere = false;
      Object.keys(groups).forEach(function (r) {
        var c = groups[r];
        if (c.length < 2) return;
        var col = c.length >= 3 ? 'brown' : mix2(c[0].color, c[1].color);
        c.forEach(function (m) { m.color = col; m.at = 0.5; });
        mixedHere = true;
      });
      var byExit = {}, merged = false;
      g.forEach(function (m) {
        var o = byExit[m.exit];
        if (o && o.src.join(',') !== m.src.join(',')) {
          o.src = o.src.concat(m.src); o.color = mix2(o.color, m.color); o.at = 0.5;
          m.color = o.color; m.at = 0.5; m.mergedInto = o; removed.push(m); merged = true;
        } else if (!o) byExit[m.exit] = m;
      });
      if (mixedHere || merged) self.events.push({ type: 'mix', x: g[0].x, y: g[0].y, merged: merged });
    });

    // 3. Wissels springen om telkens er een trein over rijdt.
    Object.keys(switchUse).forEach(function (k) {
      if (switchUse[k] % 2) { var t = b.tracks[k]; t.active = 1 - t.active; }
    });

    removed.forEach(function (m) { m.merged = true; });
    this.allMovers = movers;
    var live = movers.filter(function (m) { return removed.indexOf(m) < 0; });

    // 4. Kop-aan-kop op dezelfde rand: beide treinen mengen en rijden door elkaar heen.
    var byEdge = {};
    live.forEach(function (m) {
      var nx = m.x + DX[m.exit], ny = m.y + DY[m.exit];
      var key = m.exit === 0 || m.exit === 3 ? nx + ',' + ny + ',' + opp(m.exit) : m.x + ',' + m.y + ',' + m.exit;
      (byEdge[key] = byEdge[key] || []).push(m);
    });
    Object.keys(byEdge).forEach(function (k) {
      var g = byEdge[k];
      if (g.length === 2) {
        var mixed = mix2(g[0].color, g[1].color);
        g[0].colorAfter = mixed; g[1].colorAfter = mixed;
        self.events.push({ type: 'collide', x: g[0].x, y: g[0].y });
      }
    });

    // 5. Aankomen in het volgende vakje.
    var next = [];
    live.forEach(function (m) {
      var nx = m.x + DX[m.exit], ny = m.y + DY[m.exit], entry = opp(m.exit);
      var color = m.colorAfter || m.color;
      var info = { x: m.x, y: m.y, side: m.exit, nx: nx, ny: ny, color: color };
      if (!inGrid(nx, ny)) return self.fail('edge', info);
      var cell = b.cell(nx, ny);
      if (cell && cell.t === 'R') return self.fail('rock', info);
      if (cell && cell.t === 'O') return self.fail('station', info);
      if (cell && cell.t === 'G') {
        var g = self.goalAt(nx, ny);
        if (g.sides.indexOf(entry) < 0) return self.fail('wrongside', info);
        var i = g.remaining.indexOf(color);
        if (i < 0) { info.wanted = g.remaining.slice(); return self.fail(g.remaining.length ? 'wrongcolor' : 'full', info); }
        g.remaining.splice(i, 1);
        self.delivered++;
        m.intoGoal = true;
        self.events.push({ type: 'deliver', x: nx, y: ny, color: color });
        return;
      }
      if (cell && cell.t === 'P' && cell.sides.indexOf(entry) < 0) return self.fail('painterside', info);
      if (cell && cell.t === 'S' && cell.side !== entry) return self.fail('splitterside', info);
      if (!cell && !b.route(nx, ny, entry)) return self.fail('notrack', info);
      next.push({ id: self.nextId++, x: nx, y: ny, entry: entry, color: color });
    });
    this.movers = live;
    this.trains = next;

    // 6. Klaar? Gewonnen = alle stations vol, geen trein meer onderweg en niets gebotst
    //    (OpenTrainyard run_level: won = completed && !crashed && trains.len() == 0).
    var queued = this.outlets.some(function (o) { return o.queue.length > 0; });
    if (!this.trains.length && !queued) {
      var missing = [];
      this.goals.forEach(function (g) { missing = missing.concat(g.remaining); });
      if (this.crashed) this.status = 'crashed';
      else if (missing.length) { this.status = 'failed'; this.reason = 'missing'; this.crashAt = { missing: missing }; }
      else this.status = 'won';
    } else if (this.tick >= MAX_TICKS) {
      if (this.crashed) this.status = 'crashed';
      else { this.status = 'failed'; this.reason = 'loop'; }
    }
  };
  // Volledig doorrekenen (tests, oplossingen controleren).
  Sim.prototype.runToEnd = function () {
    while (this.status === 'running') this.step();
    return this.status;
  };

  // Plaats van een trein in een vakje (0..1 in beide richtingen) op weg van rand 'a' naar rand 'b'.
  // a of b = -1 betekent het midden van het vakje.
  var MID = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
  function pathPoint(a, b, t) {
    if (a < 0 || b < 0) {
      var p0 = a < 0 ? [0.5, 0.5] : MID[a], p1 = b < 0 ? [0.5, 0.5] : MID[b];
      return { x: p0[0] + (p1[0] - p0[0]) * t, y: p0[1] + (p1[1] - p0[1]) * t, ang: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) };
    }
    if (opp(a) === b) {
      var s = MID[a], e = MID[b];
      return { x: s[0] + (e[0] - s[0]) * t, y: s[1] + (e[1] - s[1]) * t, ang: Math.atan2(e[1] - s[1], e[0] - s[0]) };
    }
    var cx = (a === 1 || b === 1) ? 1 : 0, cy = (a === 2 || b === 2) ? 1 : 0;
    var a0 = Math.atan2(MID[a][1] - cy, MID[a][0] - cx), a1 = Math.atan2(MID[b][1] - cy, MID[b][0] - cx);
    var d = a1 - a0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    var ang = a0 + d * t;
    return { x: cx + 0.5 * Math.cos(ang), y: cy + 0.5 * Math.sin(ang), ang: ang + (d > 0 ? Math.PI / 2 : -Math.PI / 2) };
  }

  var api = {
    SIZE: SIZE, DX: DX, DY: DY, COLORS: COLORS, opp: opp, mix2: mix2, mixAll: mixAll, splitColors: splitColors,
    pieceKey: pieceKey, pieceSides: pieceSides, shareSide: shareSide, inGrid: inGrid,
    Board: Board, Sim: Sim, expandPath: expandPath, sideToward: sideToward, pathPoint: pathPoint, MAX_TICKS: MAX_TICKS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(this);
