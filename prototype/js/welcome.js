/* Welcome and goodbye: what the cluster does when the driver gets in, and when he or she leaves.
 *
 * One visit to the car is one line of time: get in, start, drive (in a few seconds), switch off, leave. Every picture is made
 * from its place on that line and nothing else, so it can be played, slowed down and pulled back and forth.
 * Three styles share the line. Each one draws its own "get in" and "leave", the rest is the theme as it is. */
(function () {
  'use strict';
  const { W, H, WING, REV, LEAN, C, COPPER, RED, MAPFONT, glass, slab, text, value, wide, blend, rgba } = window.CLUSTER;
  const $ = (id) => document.getElementById(id), stage = $('stage'), stick = $('stick'), mapEl = $('map'), ui = $('ui'), main = ui.getContext('2d');
  const HOT = [255, 243, 228], EMBER = [224, 34, 22], FLOOR = WING.y + WING.h, RUN = WING.h * LEAN;
  const TOPX = WING.R + WING.edge / 2 - 960, LOWX = TOPX + RUN;                       // the middle of an edge, counted from the middle of the screen: above and below

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), k01 = (v) => clamp(v, 0, 1), mix = (a, b, k) => a + (b - a) * k;
  const at = (t, a, b) => k01((t - a) / (b - a)), soft = (k) => k * k * (3 - 2 * k), glide = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(2 - 2 * k, 3) / 2), out = (k) => 1 - Math.pow(1 - k, 3), far = (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
  const pulse = (t, a, d) => (t < a ? 0 : Math.exp(-(t - a) / d));

  /* ---------- the line of time ---------- */
  const STYLES = {
    light: { get: 4.2, leave: 3.5 },
    red: { get: 3.8, leave: 3.7 },
    road: { get: 4.0, leave: 4.7 }
  };
  const set = { style: 'light', phone: 'later', pace: '1' };
  let segs = [], total = 0;
  function lay() {
    const s = STYLES[set.style]; let t = 0;
    segs = [['get', s.get + 1], ['start', 2.9], ['drive', 4.2], ['off', 2.2], ['leave', s.leave + 0.5]].map((x) => { const o = { name: x[0], from: t, len: x[1] }; t += x[1]; return o; }); total = t;
  }
  const seg = (name) => segs.find((s) => s.name === name), where = (T) => segs.filter((s) => T >= s.from).pop() || segs[0];

  /* ---------- the car at that moment ---------- */
  let map, theme, sim;
  const START = 1210;                                                                  // meters along the loop where it is parked
  function carAt(T) {
    const g = where(T), t = T - g.from, i = segs.indexOf(g), c = { oil: 14, water: 13, rpm: 0, v: 0, s: START, off: 1, day: 0, map: set.phone === 'now' ? 1 : 0 };
    if (g.name === 'start') {
      c.off = 1 - at(t, 0.2, 0.5); c.rpm = t < 0.2 ? 0 : mix(1480, 960, soft(at(t, 0.75, 1.7))) * out(at(t, 0.2, 0.75)); if (set.phone !== 'now') c.map = soft(at(t, 1.4, 2.6));
    }
    if (i > 1) { c.map = 1; c.off = 0; c.oil = 101; c.water = 95; c.day = 1; c.s = START + 40; c.rpm = 680; }
    if (g.name === 'drive') {
      const u = k01(t / 3.9), hill = Math.pow(Math.sin(Math.PI * u), 2); c.v = 19 * hill; c.s = START + 40 * (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI)); c.day = soft(u);
      c.oil = mix(14, 101, soft(at(t, 0.3, 3.3))); c.water = mix(13, 95, soft(at(t, 0.2, 2.6))); c.rpm = mix(960, 680, u) + hill * (1250 + 620 * Math.sin(u * 19));
    }
    if (g.name === 'off') { c.rpm = 680 * (1 - out(at(t, 0.15, 0.7))); c.off = at(t, 0.45, 0.85); }
    if (g.name === 'leave') { c.rpm = 0; c.off = 1; }
    return c;
  }
  const hm = (min) => (Math.floor(min / 60) % 12 || 12) + ':' + String(Math.floor(min) % 60).padStart(2, '0');
  function model(c) {
    const song = window.SONGS[0];
    return { us: true, dt: 0.016, snap: true, boot: 99, hasMap: c.map > 0, speed: c.v * 2.237, limit: 0, cruise: 0, fuel: 0.71, range: 312 - 12 * c.day, mileage: 24318 + Math.floor(12.4 * c.day), rpm: c.rpm, red: 6500, top: 7000,
      coldLimit: window.coldLimit(c.oil), oilC: c.oil, waterC: c.water, outC: 6, clock: hm(492 + 31 * c.day), date: 'Wed, Dec 23', eco: '24.8', trip: (12.4 * c.day).toFixed(1), tripTime: String(Math.round(31 * c.day)), word: 'OFF',
      song: { title: song.title, artist: song.artist, len: song.len, art: song.art, at: 71 + 40 * c.day }, playing: true, call: null, message: null, mode: 'COMFORT', letter: c.v > 0.3 ? 'D' : 'P', turn: null };
  }

  /* ---------- light ---------- */
  let px = 1, tmp = null;
  const grow = (ctx, n) => { ctx.shadowBlur = n * px; };
  /* a standing line of light. x, y: its middle above, X, Y: below */
  function beam(ctx, x, y, X, Y, w, c, a, hot) {
    if (a <= 0.003 || Y - y < 0.5) return;
    const h = w / 2, quad = (n) => { ctx.beginPath(); ctx.moveTo(x - n, y); ctx.lineTo(x + n, y); ctx.lineTo(X + n, Y); ctx.lineTo(X - n, Y); ctx.closePath(); };
    ctx.save(); ctx.globalAlpha *= k01(a); ctx.globalCompositeOperation = 'lighter';
    if (w > 4) { ctx.shadowColor = rgba(c, 0.95); grow(ctx, 46); ctx.fillStyle = rgba(c, 0.55); quad(h); ctx.fill(); }      // far ones are too small for a wide glow
    if (w > 2) { ctx.shadowColor = rgba(c, 0.8); grow(ctx, Math.min(15, 5 + w * 2)); } ctx.fillStyle = rgba(blend(c, HOT, hot), 1); quad(h); ctx.fill();
    ctx.shadowBlur = 0; if (hot > 0.02) { ctx.fillStyle = rgba([255, 255, 255], 0.75 * hot); quad(h * 0.5); ctx.fill(); }
    if (Math.abs(Y - FLOOR) < 6) {                                                      // it stands on glossy black
      const d = 30, f = ctx.createLinearGradient(0, Y, 0, Y + d), sx = (X - x) / Math.max(1, Y - y) * d; f.addColorStop(0, rgba(c, 0.42)); f.addColorStop(1, rgba(c, 0)); ctx.fillStyle = f;
      ctx.beginPath(); ctx.moveTo(X - h, Y + 2); ctx.lineTo(X + h, Y + 2); ctx.lineTo(X + h - sx, Y + d); ctx.lineTo(X - h - sx, Y + d); ctx.fill();
    }
    ctx.restore();
  }
  function halo(ctx, x, y, rx, ry, c, a) {
    if (a <= 0.003) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(x, y); ctx.scale(rx, ry); const f = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    f.addColorStop(0, rgba(c, a)); f.addColorStop(0.25, rgba(c, a * 0.42)); f.addColorStop(0.6, rgba(c, a * 0.1)); f.addColorStop(1, rgba(c, 0)); ctx.fillStyle = f; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
  }
  /* a line along the floor, from x0 (bright) to x1 (gone) */
  function ray(ctx, x0, x1, c, a, th) {
    if (a <= 0.003 || Math.abs(x1 - x0) < 1) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const f = ctx.createLinearGradient(x0, 0, x1, 0); f.addColorStop(0, rgba(c, a)); f.addColorStop(0.45, rgba(c, a * 0.5)); f.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = f; ctx.shadowColor = rgba(c, a * 0.8); grow(ctx, 12); ctx.fillRect(Math.min(x0, x1), FLOOR - 2.2, Math.abs(x1 - x0), th || 2.4); ctx.restore();
  }
  const spark = (ctx, x, y, c, a, r) => { halo(ctx, x, y, 150 * r, 62 * r, c, 0.75 * a); halo(ctx, x, y, 26 * r, 15 * r, HOT, a); };
  function word(ctx, a, y, size, tint) {
    if (a <= 0.003) return;
    const s = 'MERIDIAN', gap = size * 0.46; let w = -gap; const n = s.split('').map((ch) => { const q = wide(ctx, ch, size, 500, true); w += q + gap; return q; });
    ctx.save(); ctx.globalAlpha *= a; let x = 960 - w / 2; ctx.shadowColor = rgba(tint || COPPER, 0.5); grow(ctx, 22); s.split('').forEach((ch, i) => { text(ctx, ch, x, y, size, 500, C.ink, 'left', true); x += n[i] + gap; }); ctx.restore();
  }

  /* what draw() paints comes out of the dark along x, from "a" to "b". k: how far. both: from the middle to both sides */
  function wipe(ctx, k, a, b, draw, both) {
    if (k <= 0.001) return; if (k >= 0.999) { draw(ctx); return; }
    const g = tmp.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, tmp.width, tmp.height); g.setTransform(px, 0, 0, px, 0, 0); g.textBaseline = 'alphabetic';
    draw(g); g.globalCompositeOperation = 'destination-in';
    const band = 0.38, p = k * (1 + band), one = (x0, x1, r) => { const f = g.createLinearGradient(x0, 0, x1, 0); f.addColorStop(0, 'rgba(0,0,0,' + k01(p / band) + ')'); f.addColorStop(k01(p - band), 'rgba(0,0,0,' + k01(p / band) + ')'); f.addColorStop(k01(p), 'rgba(0,0,0,' + (p > 1 ? k01((p - 1) / band) : 0) + ')'); if (p < 1) f.addColorStop(1, 'rgba(0,0,0,0)'); return f; };
    if (!both) { g.fillStyle = one(a, b); g.fillRect(0, 0, W, H); }
    else {                                                                               // two halves would cut each other out: one mirrored gradient
      const f = g.createLinearGradient(2 * a - b, 0, b, 0), q = (x) => { const u = Math.abs(x); return k01((p - u) / band); }; for (let i = -10; i <= 10; i++) f.addColorStop((i + 10) / 20, 'rgba(0,0,0,' + q(i / 10) + ')'); g.fillStyle = f; g.fillRect(0, 0, W, H);
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(tmp, 0, 0); ctx.restore();
  }

  /* ---------- the cluster, in parts ----------
   * P.map how bright the map is, P.shut(ctx) paints black over what is not open yet, P.body the glass, P.edge its bright edges,
   * P.left, P.right how far the values have come out of their edge, P.foot the foot line, P.road / P.engine colors of the edges */
  const FULL = { map: 1, body: 1, edge: 1, left: 1, right: 1, foot: 1 };
  function cluster(ctx, c, P, extra) {
    const m = model(c), k = theme.k; if (P.rpm !== undefined) m.rpm = P.rpm;
    const engine = P.engine || theme.engineLight(m), road = P.road || COPPER, bright = c.map * P.map;
    Object.assign(k, { map: 1, card: 0, msg: 0, call: 0, turn: 0, over: 0, cruise: 0, fast: 0, three: 0, off: P.off === undefined ? c.off : P.off, cold: P.cold === undefined ? at(6500 - m.coldLimit, 0, 500) : P.cold });
    for (let i = 0; i < 14; i++) theme.frost[i] = i * 500 < 6500 ? k01((i * 500 - m.coldLimit) / 500 + 1) * (m.coldLimit < 6500 ? 1 : 0) : 0;
    theme.mapAlpha = bright; theme.noMap = 0; mapEl.style.opacity = bright;
    if (bright > 0.01) { map.avoid = [[WING.out, WING.y, WING.L - WING.out, WING.h], [WING.R, WING.y, W - WING.R, WING.h]]; map.paint(ctx, MAPFONT, bright, 1); }
    theme.shade(ctx); if (P.shut) P.shut(ctx);
    if (extra && extra.under) extra.under(ctx);
    const w = WING.L - WING.out;
    if (P.body > 0) { [[WING.L, -1, road], [WING.R, 1, engine]].forEach((g) => { if (P.edge < 1) glass(ctx, { x: g[0], y: WING.y, w, h: WING.h, side: g[1], run: 1, light: g[2], edge: WING.edge, grow: P.body, bare: true }); }); }
    if (P.edge > 0) {
      ctx.save(); ctx.globalAlpha = P.edge * (P.fade === undefined ? 1 : P.fade); if (P.body > 0) theme.floor(ctx, road, engine, P.body);
      glass(ctx, { x: WING.L, y: WING.y, w, h: WING.h, side: -1, run: 1, light: road, edge: WING.edge, grow: P.body }); glass(ctx, { x: WING.R, y: WING.y, w, h: WING.h, side: 1, run: 1, light: engine, edge: WING.edge, grow: P.body }); ctx.restore();
    }
    wipe(ctx, P.left, WING.L, WING.out - 30, (g) => theme.road(g, m, 1));
    wipe(ctx, P.right, WING.R, W - WING.out + 30, (g) => theme.engine(g, m, P.temps === undefined ? 1 : P.temps, 1));
    if (P.foot > 0) { wipe(ctx, P.foot, 960, W - 60, (g) => theme.foot(g, m, 1), true); ctx.save(); ctx.globalAlpha = P.foot; theme.bmw(ctx, m); ctx.restore(); }
    if (extra && extra.over) extra.over(ctx);
    theme.hood(ctx);
  }
  /* black over everything that is not between the two lines of light, which are carried on to the top of the screen */
  function between(ctx, top, low, y, a) {
    if (a <= 0.003) return; const up = low + (top - low) * (FLOOR / Math.max(1, FLOOR - y)), dn = low + (top - low) * ((FLOOR - H) / Math.max(1, FLOOR - y));
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.moveTo(960 - up, 0); ctx.lineTo(960 + up, 0); ctx.lineTo(960 + dn, H); ctx.lineTo(960 - dn, H); ctx.closePath(); ctx.fill('evenodd'); ctx.restore();
  }
  function inside(ctx, top, low, y, draw) {
    const up = low + (top - low) * (FLOOR / Math.max(1, FLOOR - y)); ctx.save(); ctx.beginPath(); ctx.moveTo(960 - up, 0); ctx.lineTo(960 + up, 0); ctx.lineTo(960 + low, FLOOR); ctx.lineTo(960 - low, FLOOR); ctx.closePath(); ctx.clip(); draw(ctx); ctx.restore();
  }

  /* ---------- one light ----------
   * A spark, the horizon, a line that rises from it: the meridian. It parts, and its halves become the edges of the panels. */
  STYLES.light.getIn = (ctx, t, c) => {
    const m = model(c), engine = theme.engineLight(m), rise = out(at(t, 0.55, 1.25)), part = glide(at(t, 1.45, 2.4)), dock = pulse(t, 2.36, 0.28), phone = c.map > 0;
    const y = mix(mix(FLOOR - 2, 168, rise), WING.y, part), top = TOPX * part, low = LOWX * part, body = soft(at(t, 2.15, 2.6)), up = at(t, 2.45, 3.05), down = at(t, 3.05, 3.65);
    cluster(ctx, c, { map: 1, shut: (g) => between(g, top, low, y, 1 - soft(at(t, 2.35, 3))), body, edge: at(t, 2.38, 2.5), left: at(t, 2.35, 3.05), right: at(t, 2.35, 2.95), foot: at(t, 2.7, 3.4), rpm: 7000 * (t < 3.05 ? soft(up) : 1 - soft(down)), off: at(t, 3.55, 3.9), temps: at(t, 2.7, 3.2) }, {
      under: (g) => {
        if (!phone) inside(g, Math.max(0, top - 8), Math.max(0, low - 8), y, (q) => { halo(q, 960, FLOOR, 620, 330, COPPER, 0.2 * soft(at(t, 1.5, 2)) * (1 - soft(at(t, 3.1, 4)))); word(q, 0.95 * (1 - soft(at(t, 3.3, 4))), 322, 54); });
      },
      over: (g) => {
        const line = far(at(t, 0.22, 1.2)), keep = 1 - soft(at(t, 2.2, 2.7)), lamp = soft(at(t, 0, 0.35));
        [-1, 1].forEach((s) => { const c1 = blend(HOT, s < 0 ? COPPER : engine, 0.35 + 0.65 * part), x = 960 + s * low; ray(g, x, x + s * 860 * line * mix(1, 0.52, part), c1, 0.95 * keep * lamp); if (part > 0) ray(g, x, x - s * 340 * part, c1, 0.7 * (1 - part)); });
        spark(g, 960, FLOOR - 1, COPPER, lamp * (1 - soft(at(t, 1.4, 1.75))), 1 + 0.5 * rise);
        const a = at(t, 0.55, 0.7) * (1 - at(t, 2.42, 2.62)), warm = 1 - 0.75 * soft(at(t, 1.6, 2.4));
        if (part <= 0) beam(g, 960, y, 960, FLOOR - 1, 5 + 3 * pulse(t, 1.25, 0.12), COPPER, a, 1); else [-1, 1].forEach((s) => beam(g, 960 + s * top, y, 960 + s * low, FLOOR - 1, mix(5, WING.edge, part), s < 0 ? COPPER : engine, a, warm));
        [-1, 1].forEach((s) => beam(g, 960 + s * TOPX, WING.y, 960 + s * LOWX, FLOOR - 1, WING.edge, s < 0 ? COPPER : engine, dock * 0.8, 0.6));
      }
    });
  };
  STYLES.light.bye = (ctx, t, c) => {
    const shut = glide(at(t, 0.75, 1.75)), p = 1 - shut, fall = Math.pow(at(t, 1.92, 2.34), 2.2), y = mix(mix(WING.y, 214, shut), FLOOR - 1, fall), top = TOPX * p, low = LOWX * p, join = pulse(t, 1.74, 0.16), hit = pulse(t, 2.34, 0.3);
    cluster(ctx, c, { map: 1, shut: (g) => between(g, top, low, y, soft(at(t, 0.35, 0.85))), body: 1, edge: 1, fade: 1 - soft(at(t, 0.5, 0.82)), left: 1 - at(t, 0.05, 0.6), right: 1 - at(t, 0.05, 0.6), foot: 1 - at(t, 0, 0.5) }, {
      over: (g) => {
        const a = at(t, 0.48, 0.68) * (1 - at(t, 2.3, 2.36));
        [-1, 1].forEach((s) => { const x = 960 + s * low; ray(g, x, x + s * mix(440, 120, shut), COPPER, 0.8 * at(t, 0.4, 0.8) * (1 - at(t, 1.5, 1.8))); if (shut > 0) ray(g, x, x - s * Math.min(low, 200), COPPER, 0.5 * at(t, 0.8, 1.2) * p); });
        if (shut >= 1) beam(g, 960, y, 960, FLOOR - 1, 5 + 6 * join, COPPER, a, 0.6 + 0.4 * join); else [-1, 1].forEach((s) => beam(g, 960 + s * top, y, 960 + s * low, FLOOR - 1, mix(5, WING.edge, p), COPPER, a, 0.2 + 0.5 * shut));
        const last = at(t, 2.2, 2.34) * (1 - soft(at(t, 2.55, 3.3)));
        [-1, 1].forEach((s) => ray(g, 960, 960 + s * (90 + 420 * out(at(t, 2.3, 2.6))) * (1 - 0.8 * soft(at(t, 2.6, 3.2))), COPPER, 0.9 * last)); spark(g, 960, FLOOR - 1, COPPER, last * (0.7 + 0.5 * hit), 0.8 + 0.7 * hit - 0.3 * at(t, 2.6, 3.3));
      }
    });
  };

  /* ---------- red line ----------
   * The rev counter wakes first and alone, block by block up to its end. From there the light runs through the car. */
  const N = 14, BX = (i) => REV.x + i * REV.step * REV.u + 2, BW = REV.step * REV.u - 4;
  function blocks(ctx, lit, flash) {
    for (let i = 0; i < N; i++) {
      const a = lit(i), f = k01(flash(i)); if (a <= 0.003) continue; const c = blend(blend(EMBER, RED, i / N * 0.6), HOT, f * 0.85);
      ctx.save(); ctx.globalAlpha = k01(a); ctx.shadowColor = rgba(RED, 0.9); grow(ctx, 10 + 26 * f); const g = ctx.createLinearGradient(0, REV.y, 0, REV.y + REV.h); g.addColorStop(0, rgba(c, 1)); g.addColorStop(1, rgba(blend(c, [70, 4, 4], 0.5), 1)); ctx.fillStyle = g; slab(ctx, BX(i), REV.y, BW, REV.h); ctx.fill(); ctx.restore();
    }
    for (let v = 1; v < 8; v++) { const a = lit(v * 2 - 1); if (a > 0.003) { ctx.save(); ctx.globalAlpha = k01(a); text(ctx, String(v), REV.x + v * REV.u - 7, 441, 27, 500, '#ff8a7c', 'center', true); ctx.restore(); } }
  }
  STYLES.red.getIn = (ctx, t, c) => {
    const m = model(c), engine = theme.engineLight(m), fire = (i) => 0.2 + 1.15 * (1 - Math.pow(1 - i / N, 1.65)), full = pulse(t, 1.44, 0.3), run = glide(at(t, 1.6, 2.35)), X = mix(1480, 40, run), cool = soft(at(t, 2.15, 3.1)), phone = c.map > 0;
    const count = k01(at(t, 0.2, 1.4)), n = N * (1 - soft(at(t, 1.75, 2.75))), wakes = soft(at(t, 1.6, 2.0)), left = at(X, 575, 90) , redR = blend(RED, engine, cool), redL = blend(RED, COPPER, cool);
    cluster(ctx, c, { map: phone ? 1 : 0, shut: (g) => { const k = X, f = g.createLinearGradient(k - 40, 0, k + 170, 0); f.addColorStop(0, '#000'); f.addColorStop(1, 'rgba(0,0,0,' + (1 - at(run, 0, 0.1)) + ')'); g.fillStyle = f; if (run < 1) g.fillRect(0, 0, W, H); const r = 1 - at(t, 1.6, 2.1); if (r > 0) { g.fillStyle = 'rgba(0,0,0,' + r + ')'; g.fillRect(0, 0, W, H); } },
      body: 0, edge: 0, left: 0, right: wakes, foot: at(t, 2.4, 3.1), rpm: 0, off: at(t, 2.75, 3.1), temps: at(t, 2.2, 2.7), engine: redR, road: redL }, {
      under: (g) => {
        const w = WING.L - WING.out; halo(g, 1610, 520, 620, 330, EMBER, (0.3 * soft(count) + 0.3 * full) * (1 - soft(at(t, 1.9, 2.7))));
        glass(g, { x: WING.R, y: WING.y, w, h: WING.h, side: 1, run: 1, light: redR, edge: WING.edge, grow: soft(at(t, 0.15, 1.4)) });
        const l = at(X, 640, 440); if (l > 0) { halo(g, 420, 520, 560, 300, EMBER, 0.34 * l * (1 - cool)); glass(g, { x: WING.L, y: WING.y, w, h: WING.h, side: -1, run: 1, light: redL, edge: WING.edge, grow: soft(l) }); }
        g.save(); g.globalAlpha = at(run, 0.5, 1); theme.floor(g, redL, redR, 1); g.restore();
        wipe(g, left, WING.L, WING.out - 30, (q) => theme.road(q, m, 1));
        if (!phone) { g.save(); g.beginPath(); g.rect(X + 30, 0, W, H); g.clip(); word(g, 0.95 * (1 - soft(at(t, 3, 3.7))), 322, 54, blend(RED, COPPER, cool)); g.restore(); }
      },
      over: (g) => {
        blocks(g, (i) => at(t, fire(i), fire(i) + 0.05) * k01(n - i), (i) => pulse(t, fire(i), 0.13) + full * 0.8);
        if (run > 0 && run < 1) { const a = Math.sin(Math.PI * k01(run * 1.04)); halo(g, X, 420, 210, 520, RED, 0.5 * a); beam(g, X + 95, 60, X - 70, FLOOR - 1, 4, RED, a, 0.7); }
      }
    });
  };
  STYLES.red.bye = (ctx, t, c) => {
    const m = model(c), hot = soft(at(t, 0, 0.45)), last = (i) => 0.85 + 1.75 * Math.pow((N - 1 - i) / (N - 1), 1.35), live = (i) => at(t, 0.1 + i * 0.028, 0.18 + i * 0.028) * (i ? 1 - at(t, last(i), last(i) + 0.07) : 1 - soft(at(t, 2.95, 3.6)));
    let sum = 0; for (let i = 1; i < N; i++) sum += 1 - at(t, last(i) - 0.03, last(i) + 0.16); const dim = Math.pow(sum / (N - 1), 1.25), red = blend(COPPER, RED, hot), ember = 1 - soft(at(t, 2.95, 3.6)), beat = 0.75 + 0.25 * Math.cos((t - 2.6) * 7);
    cluster(ctx, c, { map: dim * mix(1, 0.75, hot), body: 0, edge: 0, left: 1 - at(t, 0.1, 0.65), right: 0, foot: 1 - at(t, 0.05, 0.55), road: red, engine: red }, {
      under: (g) => {
        const w = WING.L - WING.out; g.save(); g.globalAlpha = dim; theme.floor(g, red, red, 1); [[WING.L, -1], [WING.R, 1]].forEach((q) => glass(g, { x: q[0], y: WING.y, w, h: WING.h, side: q[1], run: 1, light: red, edge: WING.edge, grow: 1 })); g.restore();
        halo(g, 1610, 520, 560, 300, EMBER, 0.26 * hot * dim); wipe(g, 1 - at(t, 0.05, 0.6), WING.R, W - WING.out + 30, (q) => theme.engine(q, m, 1, 1));
      },
      over: (g) => { blocks(g, (i) => live(i) * (i ? 0.92 : mix(0.92, beat, at(t, 2.5, 2.7))), (i) => 0.5 * pulse(t, last(i) - 0.09, 0.08) * (i ? 1 : 0)); halo(g, BX(0) + 22, REV.y + 30, 190, 110, EMBER, 0.42 * ember * beat * at(t, 2, 2.7)); }
    });
  };

  /* ---------- night road ----------
   * The edges of the panels are the lights along a road at night. They come towards you, and the last two stop. */
  const EYE = 262, near = (z) => 1 / z;
  function post(ctx, z, s, c, a, hot) { if (z < 0.3 || a <= 0) return; const q = near(z); beam(ctx, 960 + s * TOPX * q, EYE + (WING.y - EYE) * q, 960 + s * LOWX * q, EYE + (FLOOR - 1 - EYE) * q, Math.max(1.6, WING.edge * q), c, a, hot); }
  STYLES.road.getIn = (ctx, t, c) => {
    const m = model(c), engine = theme.engineLight(m), u = at(t, 0.1, 2.45), p = 1 - Math.pow(1 - u, 2.7), left = 30 * (1 - p), dock = pulse(t, 2.42, 0.3), phone = c.map > 0, body = soft(at(t, 2.15, 2.75)), dawn = soft(at(t, 0, 0.5));
    cluster(ctx, c, { map: phone ? soft(at(t, 1.7, 2.7)) : 0, body, edge: at(t, 2.38, 2.48), left: at(t, 2.3, 2.95), right: at(t, 2.3, 2.95), foot: at(t, 2.6, 3.3), rpm: 0, off: 1, temps: 1 }, {
      under: (g) => {
        halo(g, 960, EYE, 560, 74, COPPER, 0.34 * dawn * (1 - soft(at(t, 2.0, 3.0)))); halo(g, 960, EYE, 120, 20, HOT, 0.5 * dawn * (1 - soft(at(t, 1.2, 2.2))));
        const lane = dawn * (1 - soft(at(t, 1.7, 2.4))); if (lane > 0) for (let i = -2; i < 26; i++) { const z = i * 1.7 + (left % 1.7), a = near(Math.max(0.5, z)), b = near(Math.max(0.5, z + 0.75)); if (z + 0.75 < 0.55 || z > 26) continue; const y0 = EYE + 360 * b, y1 = EYE + 360 * a; g.save(); g.globalAlpha = lane * 0.5 * Math.min(1, 7 / Math.max(1, z)); g.fillStyle = '#e9edf2'; g.beginPath(); g.moveTo(960 - 7 * b, y0); g.lineTo(960 + 7 * b, y0); g.lineTo(960 + 7 * a, y1); g.lineTo(960 - 7 * a, y1); g.fill(); g.restore(); }
        if (!phone) { const z = 1 + 13 * Math.pow(1 - at(t, 0.7, 2.6), 2.4), q = near(z); g.save(); g.translate(960, EYE); g.scale(q, q); g.translate(-960, -EYE); word(g, 0.95 * soft(at(t, 0.8, 1.7)) * (1 - soft(at(t, 3.2, 3.9))), EYE + 60, 54); g.restore(); }
      },
      over: (g) => {
        for (let i = 9; i >= 0; i--) { const z = 1 - i * 3.3 + left, a = i || t < 2.46 ? dawn * Math.min(1, 5.5 / Math.max(1, z)) * (z < 1 && i ? at(z, 0.3, 0.75) : 1) * (1 - (i ? 0 : at(t, 2.42, 2.58))) : 0; [-1, 1].forEach((s) => post(g, z, s, s < 0 ? COPPER : engine, a, 0.55 * (1 - p) + 0.12)); }
        [-1, 1].forEach((s) => post(g, 1, s, s < 0 ? COPPER : engine, dock * 0.8, 0.6));
      }
    });
  };
  STYLES.road.bye = (ctx, t, c) => {
    const m = model(c), go = at(t, 2.35, 4.05), z = 1 + 25 * Math.pow(go, 2.6), red = soft(at(t, 2.0, 2.6)), col = blend(COPPER, RED, red), sum = soft(at(t, 0.4, 0.8)) * (1 - soft(at(t, 2.3, 2.75))), end = 1 - soft(at(t, 3.95, 4.45));
    cluster(ctx, c, { map: (1 - 0.8 * soft(at(t, 0, 0.6))) * (1 - soft(at(t, 2.1, 2.7))), body: 1, edge: 1, fade: 1 - soft(at(t, 2.08, 2.36)), left: 1 - at(t, 0.05, 0.6), right: 1 - at(t, 0.05, 0.6), foot: 1 - at(t, 0, 0.5), road: col, engine: col }, {
      under: (g) => {
        if (sum > 0) { g.save(); g.globalAlpha = sum; halo(g, 960, 300, 560, 150, [0, 0, 0], 0); [[m.trip, 'mi'], [m.tripTime, 'min'], [m.eco, 'mpg']].forEach((v, i) => { const x = 960 + (i - 1) * 270; value(g, v[0], v[1], x, 312, 56, C.ink, 'center'); g.fillStyle = rgba(COPPER, 0.9); g.fillRect(x - 100, 336, 200 * out(at(t, 0.5 + i * 0.12, 1.1 + i * 0.12)), 2.4); }); g.restore(); }
        halo(g, 960, EYE, 420, 46, EMBER, 0.24 * at(t, 2.5, 3.2) * end);
      },
      over: (g) => { const a = at(t, 2.04, 2.26) * end * mix(1, 0.75, go); [-1, 1].forEach((s) => post(g, z, s, col, a, 0.25)); if (go > 0.5) spark(g, 960, EYE + 14 / z * 4, RED, at(go, 0.8, 1) * end * 0.8, 0.45); }
    });
  };

  /* ---------- one picture ---------- */
  let T = 0, wasS = null;
  function draw() {
    const g = where(T), t = T - g.from, c = carAt(T), st = STYLES[set.style];
    if (c.map > 0) { map.follow(c.s, c.v, 1e9, false, 0.016, wasS === null || Math.abs(c.s - wasS) > 3); wasS = c.s; map.render(Math.round(1632 * px), Math.round(656 * px)); }
    main.setTransform(px, 0, 0, px, 0, 0); main.globalAlpha = 1; main.clearRect(0, 0, W, H); main.textBaseline = 'alphabetic';
    if (g.name === 'get' && t < st.get) st.getIn(main, t, c); else if (g.name === 'leave') st.bye(main, t, c); else cluster(main, c, FULL);
  }

  /* ---------- the page around it ---------- */
  const SAY = {
    get: { light: 'You get in. One light becomes a line, parts, and its halves turn into the edges of the panels. The right one is ice blue: the engine is cold.', red: 'You get in. The rev counter fires up alone, block by block. From the last block the light runs through the whole cluster.', road: 'You get in. Lights of a night road come towards you. The last two stop and become the edges of the panels.' },
    start: { any: 'You start the engine. OFF goes, the revs settle{later:, and the map comes as soon as the phone is connected}.' },
    drive: { any: 'The drive, half an hour in four seconds. The engine warms up, and its edge turns from ice blue to copper.' },
    off: { any: 'You switch off. The revs run down, everything else stays while you sit in the car.' },
    leave: { light: 'You leave. The two edges close like a curtain, become one line, and it sinks into a last spark.', red: 'You leave. The revs light up once more and count down. The last block glows on for a moment.', road: 'You leave. First the drive in three numbers, then two red lights that drive off into the dark.' }
  };
  let playing = false, stop = 0, last = 0, dirty = true, said = '';
  function say() { const n = where(T).name, s = (SAY[n][set.style] || SAY[n].any).replace(/\{later:(.*?)\}/, set.phone === 'now' ? '' : '$1'); if (s !== said) $('now').textContent = said = s; document.querySelectorAll('#moments button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.go === n))); }
  function play(from, to) { if (from !== undefined) T = from; stop = to === undefined ? total : to; playing = true; $('play').textContent = 'Pause'; say(); }
  function pause() { playing = false; $('play').textContent = 'Play'; }
  function moment(name) { const s = seg(name); play(s.from, name === 'start' ? s.from + s.len : s.from + s.len - 0.01); }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    if (playing) { T += dt * Number(set.pace); if (T >= stop) { T = Math.min(stop, total - 0.001); pause(); } dirty = true; }
    if (dirty) { dirty = false; draw(); say(); const r = $('time'); r.value = T; r.style.setProperty('--p', T / total * 100 + '%'); $('clock').textContent = T.toFixed(1) + ' s'; r.setAttribute('aria-valuetext', T.toFixed(1) + ' seconds'); }
    requestAnimationFrame(frame);
  }
  function layout() {
    if (stick.classList.contains('on')) { const w = innerWidth, h = innerHeight, side = h > w * 1.15, a = side ? h : w, b = side ? w : h, fw = Math.min(a, b * 8 / 3); stick.style.setProperty('--fw', fw + 'px'); stick.style.setProperty('--fh', fw * 3 / 8 + 'px'); stick.style.setProperty('--ft', side ? '90deg' : '0deg'); }
    px = stage.clientWidth * Math.min(2, devicePixelRatio || 1) / W; ui.width = Math.round(W * px); ui.height = Math.round(H * px); tmp = tmp || document.createElement('canvas'); tmp.width = ui.width; tmp.height = ui.height; dirty = true;
  }
  function choose(style) { set.style = style; lay(); $('time').max = total; document.querySelectorAll('.fn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.style === style))); dirty = true; }
  function full(on) { stick.classList.toggle('on', on); layout(); if (on && stick.requestFullscreen) stick.requestFullscreen().catch(() => {}); if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {}); (on ? $('shut') : $('full')).focus(); }

  function start(saved) {
    map = new window.PhoneMap(mapEl); map.app = 'apple'; map.look = 'dark'; map.free = true; theme = new window.Theme(); sim = null;
    if (saved && saved.set) Object.assign(set, saved.set);
    ['phone', 'pace'].forEach((k) => { const r = document.querySelector('input[name=' + k + '][value="' + set[k] + '"]'); if (r) r.checked = true; });
    choose(STYLES[set.style] ? set.style : 'light'); layout();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { T = seg('get').from + STYLES[set.style].get; pause(); } else play(0);
    requestAnimationFrame(frame);
  }
  $('styles').addEventListener('click', (e) => { const b = e.target.closest('.fn'); if (b) { choose(b.dataset.style); play(0); } });
  $('moments').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) moment(b.dataset.go); });
  $('play').addEventListener('click', () => { if (playing) pause(); else play(T >= total - 0.05 ? 0 : T); });
  $('time').addEventListener('input', (e) => { pause(); T = Math.min(Number(e.target.value), total - 0.001); dirty = true; });
  document.querySelectorAll('.seg input').forEach((i) => i.addEventListener('change', () => { set[i.name] = i.value; dirty = true; if (i.name === 'phone') moment('get'); }));
  $('full').addEventListener('click', () => full(true)); $('shut').addEventListener('click', () => full(false));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && stick.classList.contains('on')) full(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && stick.classList.contains('on')) full(false); });
  new ResizeObserver(layout).observe(stage); addEventListener('resize', layout); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { dirty = true; });

  window.VISIT = { set, choose, moment, pause, play, draw, get segs() { return segs; }, get total() { return total; }, at(name, t) { pause(); T = seg(name).from + t; draw(); say(); dirty = true; }, get canvas() { return [mapEl, ui]; } };
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ set }));
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
})();
