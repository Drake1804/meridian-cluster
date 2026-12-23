/* Things that could be added to Meridian, drawn into the theme as it is: a low tire, an open door, the volume, the drive in
 * three numbers, lanes with the turn after the next, the next speed limit, and the minutes until the engine is warm.
 *
 * cluster.js stays as it is. This file puts its own drawing around the theme's, and decides what shows when.
 * One rule for all of it: nothing here is on the screen while there is nothing to say. */
(function () {
  'use strict';
  const { WING, REV, LEAN, C, COPPER, glass, text, value, wide, rgba } = window.CLUSTER;
  const { MPH, RED, TOP } = window.ENGINE;
  const $ = (id) => document.getElementById(id), stage = $('stage'), stick = $('stick'), mapEl = $('map'), ui = $('ui'), main = ui.getContext('2d');
  const AMBER = [255, 176, 32], ALARM = [255, 86, 72], LINE = 'rgba(255,255,255,.3)';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), k01 = (v) => clamp(v, 0, 1), mix = (a, b, k) => a + (b - a) * k, ease = (k) => { k = k01(k); return k * k * (3 - 2 * k); };
  const xr = (y) => WING.R + (y - WING.y) * LEAN;
  const box = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

  /* ---------- pictures ---------- */
  const pic = (ctx, x, y, s, col, f) => { ctx.save(); ctx.translate(x, y); ctx.scale(s / 32, s / 32); ctx.fillStyle = ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.lineCap = ctx.lineJoin = 'round'; f(ctx); ctx.restore(); };
  const PIC = {
    road: (c) => { c.lineWidth = 2.4; c.beginPath(); [[5, 27.5, 11.6, 5], [27, 27.5, 20.4, 5], [16, 5.4, 16, 8.6], [16, 13.6, 16, 18], [16, 23, 16, 27.5]].forEach((l) => { c.moveTo(l[0], l[1]); c.lineTo(l[2], l[3]); }); c.stroke(); },
    fuel: (c) => {
      c.beginPath(); c.roundRect(5, 3.4, 14.4, 25.2, 2.4); c.fill(); c.save(); c.fillStyle = '#0b101b'; c.beginPath(); c.roundRect(8.2, 7, 8, 6.8, 1); c.fill(); c.restore();
      c.lineWidth = 2.4; c.beginPath(); c.moveTo(19.4, 16); c.lineTo(21.6, 16); c.quadraticCurveTo(23.4, 16, 23.4, 18); c.lineTo(23.4, 22.6); c.quadraticCurveTo(23.4, 25.2, 25.6, 25.2); c.quadraticCurveTo(27.8, 25.2, 27.8, 22.6); c.lineTo(27.8, 11.6); c.lineTo(23.2, 6.8); c.stroke();
    },
    clock: (c) => { c.beginPath(); c.arc(16, 16, 12, 0, 7); c.moveTo(16, 8.6); c.lineTo(16, 16); c.lineTo(21.2, 19.2); c.stroke(); },
    flake: (c) => { c.translate(16, 16); c.lineWidth = 2.4; for (let i = 0; i < 6; i++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -13.6); c.moveTo(-4, -11.8); c.lineTo(0, -7.8); c.lineTo(4, -11.8); c.stroke(); } },
    speaker: (c) => { c.beginPath(); c.moveTo(3.4, 11.8); c.lineTo(9, 11.8); c.lineTo(16, 5.6); c.lineTo(16, 26.4); c.lineTo(9, 20.2); c.lineTo(3.4, 20.2); c.closePath(); c.fill(); c.stroke(); }
  };
  const icon = (ctx, name, x, y, s, col) => pic(ctx, x, y, s, col, PIC[name]);
  /* louder: more waves. Silent: a cross */
  function speaker(ctx, x, y, s, col, vol) {
    icon(ctx, 'speaker', x, y, s, col);
    pic(ctx, x, y, s, col, (c) => {
      c.beginPath(); if (vol <= 0) { c.moveTo(21.4, 12); c.lineTo(29, 20); c.moveTo(29, 12); c.lineTo(21.4, 20); } else { c.arc(16, 16, 6.6, -0.8, 0.8); if (vol > 33) { c.moveTo(16 + 11.6 * Math.cos(-0.8), 16 + 11.6 * Math.sin(-0.8)); c.arc(16, 16, 11.6, -0.8, 0.8); } } c.stroke();
    });
  }

  /* The car from above, front up, centered on x, y. h: its length in px. It says two things, and both in one picture:
   * wheel: { FL, FR, RL, RR: color }, open: { FL, FR, RL, RR, trunk, hood: color } */
  const WHEEL = { FL: [-1, -29], FR: [1, -29], RL: [-1, 29], RR: [1, 29] }, HINGE = { FL: [-1, -13], FR: [1, -13], RL: [-1, 9], RR: [1, 9] };
  function carTop(ctx, x, y, h, o) {
    const small = h < 90, w = o.wheel || {}, d = o.open || {}, col = o.col || C.soft;
    ctx.save(); ctx.translate(x, y); ctx.scale(h / 100, h / 100); ctx.lineCap = ctx.lineJoin = 'round';
    Object.keys(WHEEL).forEach((k) => {                                    // the wheels stand a little out of the body, the marked one more
      const p = WHEEL[k], on = w[k], ww = on ? (small ? 13 : 10) : 6, hh = on ? (small ? 27 : 23) : 17; ctx.fillStyle = on || col; ctx.globalAlpha = on ? 1 : 0.75;
      if (on) { ctx.shadowColor = on; ctx.shadowBlur = 12; } box(ctx, p[0] * (22 + (on ? (small ? 3 : 1.5) : 0)) - ww / 2, p[1] - hh / 2, ww, hh, 3); ctx.fill(); ctx.shadowBlur = 0;
    });
    ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(-19, -30); ctx.bezierCurveTo(-19, -42, -12, -48, 0, -48); ctx.bezierCurveTo(12, -48, 19, -42, 19, -30); ctx.lineTo(19.5, 34); ctx.bezierCurveTo(19.5, 44, 14, 48, 0, 48); ctx.bezierCurveTo(-14, 48, -19.5, 44, -19.5, 34); ctx.closePath();
    ctx.fillStyle = '#0c1119'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = small ? 5 : 3; ctx.stroke();
    ctx.fillStyle = col; ctx.globalAlpha = small ? 0.9 : 0.6;                                               // windshield and rear window
    ctx.beginPath(); ctx.moveTo(-14, -15); ctx.quadraticCurveTo(0, -24, 14, -15); ctx.lineTo(11, -5); ctx.quadraticCurveTo(0, -9, -11, -5); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-11, 29); ctx.quadraticCurveTo(0, 32, 11, 29); ctx.lineTo(13, 37); ctx.quadraticCurveTo(0, 41, -13, 37); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
    if (!small) { ctx.globalAlpha = 0.35; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-12, -36); ctx.quadraticCurveTo(0, -40, 12, -36); ctx.moveTo(-15, 8); ctx.lineTo(-15, 22); ctx.moveTo(15, 8); ctx.lineTo(15, 22); ctx.stroke(); ctx.globalAlpha = 1; }
    Object.keys(HINGE).forEach((k) => {                                    // an open door stands away from the body
      if (!d[k]) return; const p = HINGE[k], ox = p[0] * 19.5; ctx.strokeStyle = d[k]; ctx.lineWidth = small ? 9.5 : 6; ctx.shadowColor = d[k]; ctx.shadowBlur = 10; ctx.beginPath(); ctx.moveTo(ox + p[0] * 2, p[1]); ctx.lineTo(ox + p[0] * (small ? 24 : 21), p[1] + (small ? 16 : 13)); ctx.stroke(); ctx.shadowBlur = 0;
    });
    if (d.trunk) { ctx.fillStyle = d.trunk; ctx.shadowColor = d.trunk; ctx.shadowBlur = 10; ctx.beginPath(); ctx.moveTo(-16, 51); ctx.lineTo(16, 51); ctx.lineTo(13, 62); ctx.lineTo(-13, 62); ctx.closePath(); ctx.fill(); }
    if (d.hood) { ctx.fillStyle = d.hood; ctx.shadowColor = d.hood; ctx.shadowBlur = 10; ctx.beginPath(); ctx.moveTo(-14, -21); ctx.quadraticCurveTo(0, -29, 14, -21); ctx.lineTo(13, -37); ctx.quadraticCurveTo(0, -45, -13, -37); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }

  /* one lane: the ways it goes, seen from above. s: height */
  function lane(ctx, ways, x, y, s, col, a, take) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s / 40, s / 40); ctx.globalAlpha *= a; ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 4.6; ctx.lineCap = ctx.lineJoin = 'round';
    const both = ways.length > 1, all = ctx.globalAlpha;
    ways.forEach((w) => {
      ctx.globalAlpha = take && w !== take ? all * 0.36 : all; const s2 = /left/i.test(w) ? -1 : 1, head = (px, py, r) => { ctx.save(); ctx.translate(px, py); ctx.rotate(r); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -8.5); ctx.lineTo(7, 2); ctx.lineTo(-7, 2); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); };
      const bend = ways.find((q) => q !== 'straight'), dx = both ? (/left/i.test(bend) ? 1 : -1) * (w === 'straight' ? 7 : 1) : 0;       // side by side, not over each other
      ctx.save(); ctx.translate(dx, 0); ctx.beginPath(); ctx.moveTo(0, 19);
      if (w === 'straight') { ctx.lineTo(0, -9); ctx.stroke(); head(0, -10, 0); }
      else if (/slight/.test(w)) { ctx.lineTo(0, 7); ctx.quadraticCurveTo(0, 1, s2 * 4, -3); ctx.lineTo(s2 * 8.5, -7.5); ctx.stroke(); head(s2 * 9.4, -8.4, s2 * Math.PI / 4); }
      else { ctx.lineTo(0, 4); ctx.quadraticCurveTo(0, -4, s2 * 6, -4); ctx.lineTo(s2 * 7, -4); ctx.stroke(); head(s2 * 8, -4, s2 * Math.PI / 2); }
      ctx.restore();
    });
    ctx.restore();
  }

  /* While run() draws, words and lines of the theme for which test(x, y) is true come out weaker, by k. That way the volume
   * can take the place of the artist and the progress without a second copy of the theme's own drawing */
  function weaker(ctx, test, k, run) {
    const one = (name) => { const was = CanvasRenderingContext2D.prototype[name]; ctx[name] = function (a, b, c, d) { const t = name === 'fillText' ? [b, c] : [a, b]; if (!test(t[0], t[1])) return was.apply(ctx, arguments); const g = ctx.globalAlpha; ctx.globalAlpha = g * k; was.apply(ctx, arguments); ctx.globalAlpha = g; }; };
    one('fillText'); one('fillRect'); try { run(); } finally { delete ctx.fillText; delete ctx.fillRect; }
  }

  /* ---------- what is going on ---------- */
  const set = { scene: 'tyre', units: 'us', phone: 'yes', low: 'some', door: 'FL', zones: false };
  const fx = { t: 0, tyre: false, door: '', gear: false, vol: 14, volFor: 0, volTo: null, off: false, cardFor: 0, cardOf: '' };
  const K = { card: 0, note: 0, vol: 0, sum: 0, lane: 0, next: 0, mins: 0 };
  let map, sim, theme, limits = [];

  const TYRE = {                                                            // what the car says and what it wants, front left, front right, rear left, rear right
    us: { unit: 'psi', want: [35, 35, 39, 39], some: [35, 31, 39, 40], much: [35, 26, 39, 40], say: (v) => String(Math.round(v)) },
    eu: { unit: 'bar', want: [2.4, 2.4, 2.7, 2.7], some: [2.4, 2.1, 2.7, 2.8], much: [2.4, 1.8, 2.7, 2.8], say: (v) => v.toFixed(1) }
  };
  const NAME = { FL: 'Door open', FR: 'Door open', RL: 'Door open', RR: 'Door open', trunk: 'Tailgate open', hood: 'Hood open' };
  function tyres() {
    const t = TYRE[set.units], is = t[set.low], i = 1, gap = t.want[i] - is[i], bad = is[i] <= t.want[i] * 0.8;      // red from a fifth too little, as M Kombi has it
    return { unit: t.unit, all: is.map(t.say), i, key: 'FR', num: t.say(is[i]), gap: t.say(gap), want: t.say(t.want[i]), rgb: bad ? ALARM : AMBER, col: bad ? C.red : C.amber };
  }
  const doorCol = () => (fx.gear ? C.amber : C.ink);

  /* ---------- the theme, with the additions in it ---------- */
  function addTo(T) {
    const B = window.Theme.prototype;

    /* from the map to the music at once, without a fade: the theme has not looked up the song's cover yet */
    T.tick = function (m, dt, snap) { B.tick.call(this, m, dt, snap); if (this.behind === null && this.k.map < 1) { this.behind = m.song.art; this.blend = 1; } };

    /* top right: the turn card, below it the lanes */
    T.route = function (ctx, m, light) {
      B.route.call(this, ctx, m, light);
      const y = 90, w = 366, h = 150;
      const l = ease(K.lane) * ease(this.k.turn), L = this.lanes; if (l < 0.01 || !L) return;
      const Y = y + h + 5 - 12 * (1 - l), X = xr(y + h + 5), hh = 68, cy = Y + hh / 2; ctx.save(); ctx.globalAlpha = l; glass(ctx, { x: X, y: Y, w, h: hh, side: 1, run: 0, light, edge: 9 });
      let px = X + 62; const step = 54;
      L.rows.forEach((r, i) => {
        if (i) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 2; ctx.setLineDash([7, 7]); ctx.beginPath(); ctx.moveTo(px - step / 2 - 5, cy - 22); ctx.lineTo(px - step / 2 + 5, cy + 22); ctx.stroke(); ctx.restore(); }
        lane(ctx, r.ways, px, cy, 47, r.go ? C.ink : C.soft, r.go ? 1 : 0.36, r.go && r.ways.length > 1 ? r.take : ''); px += step;
      });
      if (L.then) { const rx = X + w - 14; lane(ctx, [L.then], rx, cy, 40, C.ink, 1); text(ctx, 'then', rx - 26, cy + 9, 25, 500, C.dim, 'right'); }
      ctx.restore();
    };

    /* the next limit, small, under the one that counts now. The arrow says: ahead */
    T.sign = function (ctx, m, txt) {
      B.sign.call(this, ctx, m, txt); const a = ease(K.next); if (a < 0.01 || !this.ahead) return;
      const x = m.us ? 456 : 459, y = 535, ink = '#15191e', n = String(this.ahead); ctx.save(); ctx.globalAlpha = txt * a * 0.92;
      ctx.strokeStyle = C.soft; ctx.lineWidth = 3; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(x - 33, y + 13); ctx.lineTo(x - 33, y - 12); ctx.moveTo(x - 40, y - 4); ctx.lineTo(x - 33, y - 12); ctx.lineTo(x - 26, y - 4); ctx.stroke();
      if (m.us) { ctx.fillStyle = '#e6eaed'; box(ctx, x - 17, y - 21, 34, 42, 5); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.5; box(ctx, x - 14.6, y - 18.6, 29.2, 37.2, 3.4); ctx.stroke(); text(ctx, n, x, y + 8.5, 24, 700, ink, 'center'); }
      else { ctx.fillStyle = '#e6eaed'; ctx.beginPath(); ctx.arc(x, y, 21, 0, 7); ctx.fill(); ctx.strokeStyle = '#d8231c'; ctx.lineWidth = 4.8; ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.stroke(); text(ctx, n, x, y + 7, n.length > 2 ? 16 : 20, 600, ink, 'center'); }
      ctx.restore();
    };

    /* the snowflake gets the minutes until the last block is free */
    T.engine = function (ctx, m, txt, grow) {
      const k = this.k, cold = k.cold, a = ease(K.mins), room = (RED - m.coldLimit) / 1000 * REV.u;
      if (a < 0.01 || room < 112) return B.engine.call(this, ctx, m, txt, grow);
      k.cold = 0; B.engine.call(this, ctx, m, txt, grow); k.cold = cold;
      const s = m.minutes + ' min', w = 26 + 8 + wide(ctx, s, 25, 600), x = this.frostX - w / 2, y = REV.y + REV.h / 2;
      ctx.save(); ctx.globalAlpha = ease(cold) * txt * (1 - ease(k.over)) * (1 - ease(k.off)); ctx.shadowColor = 'rgba(8,22,40,.95)'; ctx.shadowBlur = 8; icon(ctx, 'flake', x, y - 13, 26, '#eaf6ff'); text(ctx, s, x + 34, y + 9, 25, 600, '#eaf6ff'); ctx.restore();
    };

    /* foot line: the volume in the song's place, and one free place, right of BMW's gear, for what is wrong with the car */
    T.song = function (ctx, m, alpha) {
      const v = ease(K.vol), e = ease(this.k.card), X = 646, Y = mix(649, 554, e), cs = mix(54, 104, e), tx = mix(X, X + 58, e) + cs + mix(16, 22, e), right = mix(1174, X + 504, e), ay = mix(700, Y + 95, e), px = mix(X, tx, e), pw = right - px, py = mix(709, Y + 118, e), s = mix(24, 27, e);
      if (v < 0.01) return B.song.call(this, ctx, m, alpha);
      weaker(ctx, (x, y) => (Math.abs(x - tx) < 1 && Math.abs(y - ay) < 1) || (Math.abs(y - py) < 1 && Math.abs(x - px) < 1), 1 - v, () => B.song.call(this, ctx, m, alpha));
      ctx.save(); ctx.globalAlpha = alpha * v; loud(ctx, tx, ay, s, px, py, pw, 3); ctx.restore();
    };
    T.quiet = function (ctx, m, a) {                                      // the music view: the same, larger
      const v = ease(K.vol); a *= 1 - ease(K.sum); if (a < 0.01) return; if (v < 0.01) return B.quiet.call(this, ctx, m, a);      // the drive's numbers take its place
      const tx = 960 - 353 + 266; weaker(ctx, (x, y) => y === 378 || y === 338, 1 - v, () => B.quiet.call(this, ctx, m, a)); ctx.save(); ctx.globalAlpha = a * v; loud(ctx, tx, 380, 30, tx, 338, 440, 4); ctx.restore();
    };
    function loud(ctx, x, y, s, px, py, pw, th) {
      speaker(ctx, x - 3, y - s * 0.94, s * 1.2, C.ink, fx.vol); text(ctx, String(Math.round(fx.vol)), x + s * 1.38, y, s * 1.04, 500, C.ink, 'left', true);
      ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(px, py, pw, th); ctx.fillStyle = C.ink; ctx.fillRect(px, py, pw * k01(fx.vol / 100), th);
    }
    T.foot = function (ctx, m, txt) {
      const c = ease(K.card), msg = this.k.msg; this.k.msg = Math.max(msg, K.card, this.noMap > 0 ? K.sum : 0); B.foot.call(this, ctx, m, txt); this.k.msg = msg;
      const n = ease(K.note) * txt, t = tyres(), x = 1480, y = 698, W = 166;
      if (n > 0.01) {
        const wheel = {}, open = {}; if (fx.tyre) wheel[t.key] = t.col; if (fx.door) open[fx.door] = doorCol();
        const beat = fx.door && fx.gear ? 0.72 + 0.28 * Math.cos(fx.t * 5) : 1, col = fx.door && fx.gear ? C.amber : fx.tyre ? t.col : LINE;
        ctx.save(); ctx.globalAlpha = n * beat; carTop(ctx, x + 27, 672, 60, { wheel, open, col: fx.door ? '#8b97a6' : C.soft }); ctx.globalAlpha = n; if (fx.tyre) value(ctx, t.num, t.unit, x + 62, y - 9, 33, t.col); ctx.fillStyle = col; ctx.fillRect(x, y + 11, W, 2.4); ctx.restore();
      }
      if (c > 0.01) card(ctx, t, c * txt * (1 - ease(msg)));
    };

    /* the same card a new song opens: the car, and what is wrong with it */
    function card(ctx, t, a) {
      const X = 646, Y = 554 + 24 * (1 - a), w = 484, h = 158, tyre = fx.cardOf === 'tyre', cx = X + (tyre ? 160 : 120), cy = Y + h / 2 + (fx.door === 'trunk' && !tyre ? -6 : 0), tx = X + (tyre ? 268 : 226);
      ctx.save(); ctx.globalAlpha = a; glass(ctx, { x: X - 6, y: Y, w, h, side: 1, run: 0, light: tyre ? t.rgb : AMBER, edge: 9 });
      if (tyre) {
        carTop(ctx, cx, cy, 126, { wheel: { [t.key]: t.col } });
        t.all.forEach((s, i) => { const low = i === t.i, left = i % 2 === 0; text(ctx, s, cx + (left ? -40 : 42), Y + (i < 2 ? 54 : 127), 29, low ? 600 : 500, low ? t.col : C.soft, left ? 'right' : 'left', true); });
        value(ctx, t.gap, t.unit + ' low', tx, Y + 74, 38, t.col); text(ctx, 'Should be ' + t.want, tx + 1, Y + 108, 26, 400, C.dim);
      } else { carTop(ctx, cx, cy, 118, { open: { [fx.door]: C.amber } }); text(ctx, NAME[fx.door] || '', tx, Y + 92, 36, 500, C.ink); }
      ctx.restore();
    }

    /* the drive in the middle: everything else in the map's window steps back */
    T.floor = function (ctx, a, b, grow) {
      const s = ease(K.sum);
      if (s > 0.01) {
        const D = this.drive, us = set.units === 'us'; ctx.save(); ctx.globalAlpha = 0.8 * s; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1920, 720); ctx.globalAlpha = s; const soft = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); soft.addColorStop(0, '#000'); soft.addColorStop(0.62, 'rgba(0,0,0,.94)'); soft.addColorStop(1, 'rgba(0,0,0,0)'); ctx.save(); ctx.translate(960, 268); ctx.scale(640, 170); ctx.fillStyle = soft; ctx.fillRect(-1, -1, 2, 2); ctx.restore(); ctx.globalAlpha = s;
        [['road', D.far, us ? 'mi' : 'km'], ['clock', D.min, 'min'], ['fuel', D.use, us ? 'mpg' : 'l/100 km']].forEach((v, i) => { const w = us ? 256 : 290, x = 960 + (i - 1) * (w + 48) - w / 2; icon(ctx, v[0], x - 4, 196 + 10 * (1 - s), 46, C.soft); value(ctx, v[1], v[2], x - 2, 306 + 10 * (1 - s), us ? 60 : 56, C.ink); ctx.fillStyle = rgba(COPPER, 0.9); ctx.fillRect(x, 330, w, 3); });
        ctx.restore();
      }
      B.floor.call(this, ctx, a, b, grow);
    };
  }

  /* ---------- car -> what the theme shows ---------- */
  const LIMIT_EU = { 25: 40, 30: 50, 35: 60, 40: 60, 45: 70, 65: 110 };
  const hm = (s) => { const h = Math.floor(s / 3600) % 12 || 12, m = Math.floor(s / 60) % 60; return h + ':' + String(m).padStart(2, '0'); };
  const way = (m, us) => { if (us) { const mi = m / 1609.34; return mi >= 0.095 ? mi.toFixed(1) + ' mi' : Math.max(50, Math.round(m * 3.281 / 50) * 50) + ' ft'; } return m >= 950 ? (m / 1000).toFixed(1) + ' km' : Math.max(10, Math.round(m / (m > 250 ? 50 : 10)) * (m > 250 ? 50 : 10)) + ' m'; };
  const mphAt = (s) => (map.route.legs[map.at((s + sim.len) % sim.len).leg] || map.route.legs[1]).mph;
  const side = (t) => (t === 'left' ? 'left' : t === 'right' ? 'right' : 'slightRight');
  const minutesLeft = (oil) => Math.max(1, Math.round(470 * Math.log((103 - oil) / 23) / 60));     // the pretend car warms up like this; the real one has to be watched for a minute or two first

  function model(dt) {
    const us = set.units === 'us', n = sim.near || sim.next(), mph = mphAt(sim.s), off = fx.off;
    const left = (sim.turns[5].s + 900 - sim.s + sim.len * 2) % sim.len + 9200, secs = left / 14.6, song = window.SONGS[sim.song];
    theme.drive = { far: us ? '12.4' : '20.0', min: '31', use: us ? '27.6' : '8.5' };
    return {
      us, dt, snap: sim.snap, zones: set.zones, boot: 99, hasMap: set.phone === 'yes', speed: us ? sim.v / MPH : sim.v * 3.6, limit: us ? mph : LIMIT_EU[mph], cruise: 0,
      fuel: sim.fuel, range: sim.fuel * 440 * (us ? 1 : 1.609), mileage: Math.floor((us ? 24318 : 39137) + sim.trip * (us ? 1 : 1.609)), rpm: off ? Math.max(0, sim.rpm - 40) : sim.rpm, red: RED, top: TOP, coldLimit: window.coldLimit(sim.oil), oilC: sim.oil, waterC: sim.water,
      engineOff: off, word: off ? 'OFF' : 'READY', outC: sim.outside, clock: hm(sim.clock), date: us ? 'Wed, Dec 23' : 'Wed 23 Dec', trip: us ? '12.4' : '20.0', eco: us ? '24.8' : '9.5', tripTime: '31', minutes: minutesLeft(sim.oil), drive: theme.drive,
      song: { title: song.title, artist: song.artist, len: song.len, art: song.art, at: sim.songAt }, songNew: 0, playing: true, call: null, message: null, blink: fx.gear || sim.pos === 'P' ? null : sim.blink, belt: false, letter: fx.gear ? 'D' : sim.pos, mode: 'COMFORT',
      turn: off || set.phone !== 'yes' || set.scene === 'door' || !n.turn ? null : { type: n.turn.type, road: n.turn.road, exit: n.turn.exit, big: n.turn.big, d: n.d, dist: way(n.d, us) }, eta: { at: hm(sim.clock + secs), left: Math.max(1, Math.round(secs / 60)) + ' min · ' + (us ? (left / 1609.34).toFixed(1) + ' mi' : (left / 1000).toFixed(1) + ' km') }
    };
  }

  /* what shows when */
  function step(dt, run) {
    const go = (k, on, t) => { const to = on ? 1 : 0; K[k] = to > K[k] ? Math.min(1, K[k] + dt / t) : Math.max(to, K[k] - dt / t); };
    if (run) { fx.t += dt; fx.cardFor = Math.max(0, fx.cardFor - dt); fx.volFor = Math.max(0, fx.volFor - dt); }
    const t = fx.t, S = set.scene, was = (a) => t >= a && t - dt < a;
    if (run) {
      if (S === 'tyre' && was(1)) { fx.tyre = true; fx.cardOf = 'tyre'; fx.cardFor = 7; }
      if (S === 'sum' && was(1.8)) { fx.off = true; sim.held.rpm = 0; say('Switched off. The drive stands in the middle for ten seconds, then the map or the music comes back.'); }
      if (S === 'door' && was(1)) fx.door = set.door;
      if (S === 'door' && was(4.5)) { fx.gear = true; fx.cardOf = 'door'; fx.cardFor = 6; say('Now in D. The card opens in amber, then the small car stays amber until everything is shut.'); }
      if (fx.volTo !== null) { fx.volFor = 2.6; if (t - (fx.volAt || 0) > 0.13) { fx.volAt = t; fx.vol += Math.sign(fx.volTo - fx.vol); if (Math.round(fx.vol) === fx.volTo) fx.volTo = null; } }
    }
    const n = sim.near || sim.next(), T = sim.turns, i = T.indexOf(n.turn), after = T[(i + 1) % T.length];
    go('card', fx.cardFor > 0, 0.4); go('note', (fx.tyre || !!fx.door) && K.card < 0.4, 0.35); go('vol', fx.volFor > 0, 0.22); go('sum', fx.off && t > 2.4 && t < 12.4, 0.5); go('mins', S === 'warm', 0.3);
    const lanes = S === 'lanes' && n.d < (n.turn.big ? 1300 : 260); if (lanes) theme.lanes = { rows: n.turn.big ? [{ ways: ['straight'] }, { ways: ['straight'] }, { ways: ['straight', 'slightRight'], go: 1, take: 'slightRight' }, { ways: ['slightRight'], go: 1 }] : n.turn.type === 'left' ? [{ ways: ['left'], go: 1 }, { ways: ['straight'] }, { ways: ['straight', 'right'] }] : [{ ways: ['left'] }, { ways: ['straight'] }, { ways: ['right'], go: 1 }], then: side(after.type) };
    go('lane', lanes, 0.35);
    const now = mphAt(sim.s); let next = 0; for (let d = 20; d <= 230 && !next; d += 10) { const q = mphAt(sim.s + d); if (q !== now) next = q; }
    if (S === 'next' && next) theme.ahead = set.units === 'us' ? next : LIMIT_EU[next]; go('next', S === 'next' && next > 0, 0.3);
  }

  /* ---------- the page ---------- */
  const SAY = {
    tyre: 'Driving, and the front right tire has lost air. The card opens once, then folds into the free place next to BMW’s gear.',
    door: 'Standing in P with the engine running. An open door is a small white sign, nothing more.',
    vol: 'Somebody turns the volume up. It takes the artist’s place for three seconds.',
    sum: 'Parked. The engine is switched off in two seconds.',
    lanes: 'An exit is coming up. The lanes come under the turn card, the ones to take are bright. At the right: the turn right after it.',
    next: 'The limit is about to change. The next one stands small under the one that counts now.',
    warm: 'Cold engine. The snowflake says how long until all revs are free. Here it warms up 12 times faster than a real car.'
  };
  let running = true, said = '', px = 1, last = 0;
  function say(s) { if (s !== said) $('now').textContent = said = s; }
  function play(on) { running = on; $('play').textContent = on ? 'Pause' : 'Play'; }
  function pressed() { document.querySelectorAll('.fn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.do === set.scene))); document.querySelectorAll('[data-for]').forEach((f) => { f.hidden = f.dataset.for !== set.scene; }); }
  function scene(name, still) {
    set.scene = name; Object.assign(fx, { t: 0, tyre: false, door: '', gear: false, volFor: 0, volTo: null, volAt: 0, off: false, cardFor: 0, cardOf: '' }); Object.keys(K).forEach((k) => { K[k] = 0; }); theme.lanes = null; theme.ahead = 0;
    sim.reset(name === 'lanes' ? 'highway' : 'city'); sim.cruise = 0; sim.trip = 12.4;
    if (name === 'sum' || name === 'door') { sim.v = 0; sim.held.speed = 0; sim.pos = 'P'; sim.rpm = 640; }
    if (name === 'lanes') { const T = sim.turns, x = T.filter((t) => t.exit)[0] || T[4]; sim.s = (x.s - 700 + sim.len) % sim.len; sim.v = 27; sim.gear = 8; }
    if (name === 'next' && limits.length) { sim.s = (limits[0] - 270 + sim.len) % sim.len; sim.v = sim.calm[Math.floor(sim.s / map.route.step)]; sim.gear = 4; sim.rpm = sim.wheelRpm(); }
    if (name === 'warm') { sim.reset('cold'); Object.assign(sim, { s: 150, v: 13, pos: 'D', gear: 4, oil: 21, water: 31, boot: 99, since: 20, belt: 0, idle: 980 }); sim.rpm = sim.wheelRpm(); }
    if (name === 'vol') { fx.vol = 24; fx.volTo = 38; }
    sim.near = sim.next(); sim.snap = true; pressed(); say(SAY[name]); if (!still) play(true);
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; if (running) sim.step(dt); draw(dt, running); requestAnimationFrame(frame);
  }
  function draw(dt, run) {
    step(dt, run); map.app = 'apple'; map.look = 'dark'; map.free = false; const n = sim.near || sim.next(), idle = set.scene === 'door' || set.scene === 'sum'; map.follow(sim.s, sim.v, idle ? 1e9 : n.d, n.turn.big, run ? dt : 0, sim.snap);
    if (theme.mapAlpha !== 0 || set.phone === 'yes') map.render(Math.round(1632 * px), Math.round(656 * px));
    main.setTransform(px, 0, 0, px, 0, 0); theme.draw(main, model(dt), dt, map); mapEl.style.opacity = theme.mapAlpha; sim.snap = false;
    const v = $('vol'); if (document.activeElement !== v || fx.volTo !== null) v.value = fx.vol; v.style.setProperty('--p', v.value + '%'); $('volOut').textContent = String(Math.round(fx.vol));
  }
  function layout() {
    if (stick.classList.contains('on')) { const w = innerWidth, h = innerHeight, turn = h > w * 1.15, a = turn ? h : w, b = turn ? w : h, fw = Math.min(a, b * 8 / 3); stick.style.setProperty('--fw', fw + 'px'); stick.style.setProperty('--fh', fw * 3 / 8 + 'px'); stick.style.setProperty('--ft', turn ? '90deg' : '0deg'); }
    px = stage.clientWidth * Math.min(2, devicePixelRatio || 1) / 1920; ui.width = Math.round(1920 * px); ui.height = Math.round(720 * px);
  }
  function full(on) { stick.classList.toggle('on', on); layout(); if (on && stick.requestFullscreen) stick.requestFullscreen().catch(() => {}); if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {}); (on ? $('shut') : $('full')).focus(); }

  function start(saved) {
    map = new window.PhoneMap(mapEl); sim = new window.Sim(map); theme = new window.Theme(); addTo(theme);
    for (let s = 0; s < sim.len; s += 10) if (mphAt(s) !== mphAt(s + 10) && mphAt(s) < 50 && mphAt(s + 10) < 50) limits.push(s + 10);
    if (saved && saved.set) Object.assign(set, saved.set); if (!(set.scene in SAY)) set.scene = 'tyre';
    document.querySelectorAll('.seg input[type=radio]').forEach((r) => { r.checked = set[r.name] === r.value; }); $('zones').checked = set.zones;
    layout(); scene(set.scene, true);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {       // standing still, with the card open
      if (set.scene === 'tyre') { fx.t = 2; fx.tyre = true; fx.cardOf = 'tyre'; fx.cardFor = 7; K.card = 1; } play(false); say('Paused, because your device asks for less motion. Press one below to see it move.');
    }
    requestAnimationFrame(frame);
  }
  document.querySelectorAll('.fns').forEach((f) => f.addEventListener('click', (e) => { const b = e.target.closest('.fn'); if (b) scene(b.dataset.do); }));
  document.querySelectorAll('.seg input').forEach((i) => i.addEventListener('change', () => { if (i.type === 'checkbox') { set.zones = i.checked; return; } set[i.name] = i.value; if (/^(low|door)$/.test(i.name)) scene(set.scene); }));
  $('vol').addEventListener('input', (e) => { if (!running) play(true); fx.volTo = null; fx.vol = Number(e.target.value); fx.volFor = 2.6; });
  $('play').addEventListener('click', () => play(!running)); $('again').addEventListener('click', () => scene(set.scene));
  $('full').addEventListener('click', () => full(true)); $('shut').addEventListener('click', () => full(false));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && stick.classList.contains('on')) full(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && stick.classList.contains('on')) full(false); });
  new ResizeObserver(layout).observe(stage); addEventListener('resize', layout);

  /* for looking at one moment: plays the scene up to t seconds at once */
  window.ADD = { set, fx, K, scene, get sim() { return sim; }, get theme() { return theme; }, at(name, t, o) { Object.assign(set, o || {}); scene(name, true); play(false); for (let i = 0; i * 0.04 < t; i++) { sim.step(0.04); draw(0.04, true); } draw(0, false); return said; } };
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ set }));
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
})();
