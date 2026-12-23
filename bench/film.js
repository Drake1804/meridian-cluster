/* film.js - helpers for looking at the app on the bench page: stills next to the prototype, and movements as strips of frames.
 *   await BENCH.st('name', { ...still }, { over, card, keep, ms })     app and prototype from the same frozen state
 *   await BENCH.gallery('name', [[label, still], ...], ms, { cols, crop })
 *   const T = BENCH.tape(); ... T.stop(); T.show(ms)     keeps every message to the cluster and draws the picture of any moment again, to the millisecond
 *   await BENCH.clip('welcome')     the film in the README: somebody gets in, drives a little and leaves. Saves bench/shots/welcome/0000.png and so on, 30 for each second.
 *                                   Then: python3 bench/clip.py bench/shots/welcome docs/welcome.webp
 *   await BENCH.film('name', frames, ms between them, act, { cols, crop, wait })   saves bench/shots/name.png */
(function () {
  'use strict';
  const B = window.BENCH;
  B.st = async (name, still, o) => {
    o = o || {}; B.hold = false; B.set('app'); B.extras = true; await B.car({ still }); await B.wait(o.ms || 4200);
    const t = B.truth, m = B.model(t, 0.01), full = m.turn && t.kmh > 0 && !o.keep;         // a frozen picture keeps its distance, the app counts on: the card is full by now
    B.over(Object.assign({}, full ? { turn: Object.assign({}, m.turn, { d: 1 }) } : {}, o.over || {}));
    let r; try { r = await B.compare(name, { settle: true, card: !!o.card }); } finally { B.over({}); B.set('app'); B.extras = true; }
    return name + ' mean ' + r.mean + ' over40 ' + r.over40 + ' | ' + r.where.slice(0, 5).join(' | ');
  };
  /* the same corner of the cluster in many states: list = [[label, still], ...] */
  B.gallery = async (name, list, ms, o) => {
    o = o || {}; B.hold = false; B.set('app'); const cols = o.cols || 3, crop = o.crop || [0, 0, 1920, 720], w = Math.round(1920 / cols), h = Math.round(w * crop[3] / crop[2]), sh = document.createElement('canvas');
    sh.width = w * cols; sh.height = (h + 4) * Math.ceil(list.length / cols); const x = sh.getContext('2d'); x.fillStyle = '#556'; x.fillRect(0, 0, sh.width, sh.height);
    for (let i = 0; i < list.length; i++) {
      if (o.each) await o.each(list[i][1]); else await B.car({ still: list[i][1] }); await B.wait(ms); B.frame(0.016);
      const cx = (i % cols) * w, cy = Math.floor(i / cols) * (h + 4); x.drawImage(B.compose('app'), crop[0], crop[1], crop[2], crop[3], cx, cy, w - 4, h); x.fillStyle = '#ffd85a'; x.font = '16px Menlo'; x.fillText(list[i][0], cx + 8, cy + 18);
    }
    const b = await new Promise((ok) => sh.toBlob(ok)); await fetch('/save?to=' + encodeURIComponent('bench/shots/' + name + '.png'), { method: 'POST', body: b });
  };
  B.tape = () => {
    const from = Scene.from(JSON.parse(JSON.stringify(B.scene.toJSON()))), t0 = Date.now(), first = { truth: B.truth, map: B.mapState }, tape = B.rec = []; let i = 0, at = 0, was = null;
    const start = () => { B.scene = Scene.from(JSON.parse(JSON.stringify(from.toJSON()))); B.truth = first.truth; B.mapState = first.map; i = 0; at = 0; };
    return {
      t0, tape, stop() { B.rec = null; B.replay = true; B.hold = true; was = [B.scene, B.truth, B.mapState]; this.ms = Date.now() - t0; start(); },
      show(ms, truth) {                                      // forwards only, or from the start again. truth: what the car does then, if that is known better than from the messages
        if (ms < at) start(); const dt = Math.max(0.001, (ms - at) / 1000); at = ms;
        for (; i < tape.length && tape[i][0] - t0 <= ms; i++) { const m = tape[i][1]; if (m.t === 'op' && m.m.op !== 'pixels') B.scene.apply(m.m, m.m.now); else if (m.t === 'truth') B.truth = m.v; else if (m.t === 'map') B.mapState = m.m; }
        if (truth) B.truth = Object.assign({}, B.truth, truth); B.clock = () => t0 + ms; B.frame(dt); return B.compose('app');
      },
      end() { B.clock = () => Date.now(); B.replay = false; B.hold = false; [B.scene, B.truth, B.mapState] = was; }
    };
  };
  /* what the car does in the film, t: seconds after the light has begun */
  const OFF = 12.6, LEFT = 13.4, story = (t) => {
    const GO = 5.5, UP = 3.4, ON = 0.5, DOWN = 3, V = 12, u = Math.max(0, Math.min(1, (t - GO) / UP)), d = Math.max(0, Math.min(1, (t - GO - UP - ON) / DOWN)), S = (k) => k * k * (3 - 2 * k), I = (k) => k * k * k - k * k * k * k / 2;      // I: the way driven while the speed goes up along S
    const v = V * (S(u) - S(d)), s = V * (UP * I(u) + Math.max(0, t - GO - UP) - DOWN * I(d)), way = 128 - s, start = Math.max(0, t - 4.6), gears = [0, 3.6, 6.4, 9.4], g = gears.filter((x) => v >= x).length, idle = start <= 0 || t >= OFF ? 0 : start < 0.5 ? 1300 * S(start / 0.5) : 680 + 620 * Math.exp(-(start - 0.5) / 0.25);
    return { s: 1500 + s, v, kmh: v * 3.6, rpm: idle ? Math.max(idle, v * [0, 330, 215, 160, 128][g] * (u < 1 ? 1.25 : 0.95)) : 0, gear: t < 5.1 || t > 12.3 ? 'P' : 'D' + g, condition: t >= LEFT ? 3 : t >= OFF ? 5 : t < 4.6 ? 5 : t < 5.4 ? 8 : 10, near: way, turn: { type: 'right', road: 'Harbor Ave', exit: '', big: false, d: way }, leftM: 13360 - s };
  };
  B.clip = async (name, o) => {
    o = Object.assign({ fps: 30, w: 960, h: 360 }, o); B.hold = false; B.set('app'); B.extras = true; await B.car({ still: { kmh: 0, rpm: 0, v: 0, condition: 3, gear: 'P' } }); await B.wait(o.away || 24000);
    const T = B.tape(), begun = () => { const x = T.tape.filter((m) => m[1].t === 'op' && m[1].m.op === 'animate' && m[1].m.name === 'u_line'); return x.length ? x[0][0] + 200 : 0; };
    await B.car({ still: { kmh: 0, rpm: 0, v: 0, condition: 5, gear: 'P' } }); while (!begun()) await B.wait(5); const z = begun(); B.hold = true;
    for (let t = 0; t < LEFT + 0.3; t = (Date.now() - z) / 1000) { await B.car({ go: story(t) }); await B.wait(15); } await B.wait(4200); T.stop();
    const c = document.createElement('canvas'), x = c.getContext('2d'), out = T.tape.filter((m) => m[1].t === 'op' && m[1].m.op === 'animate' && m[1].m.name === 'u_line')[1][0] + 60, n = Math.round((out - z + 3350 + 250) / 1000 * o.fps); c.width = o.w; c.height = o.h; x.imageSmoothingQuality = 'high';
    for (let i = 0; i < n; i++) {
      const t = i / o.fps - 0.25; x.drawImage(T.show(z - T.t0 + t * 1000, story(t)), 0, 0, o.w, o.h); const b = await new Promise((ok) => c.toBlob(ok));
      await fetch('/save?to=' + encodeURIComponent('bench/shots/' + name + '/' + String(i).padStart(4, '0') + '.png'), { method: 'POST', body: b });
    }
    T.end(); return n;
  };
  B.film = async (name, n, gap, act, o) => {
    o = o || {}; B.hold = false; B.set('app'); const cols = o.cols || 3, crop = o.crop || [0, 0, 1920, 720], w = Math.round(1920 / cols), h = Math.round(w * crop[3] / crop[2]), rows = Math.ceil(n / cols), sh = document.createElement('canvas');
    sh.width = w * cols; sh.height = (h + 4) * rows; const x = sh.getContext('2d'); x.fillStyle = '#556'; x.fillRect(0, 0, sh.width, sh.height);
    if (act) await act(); if (o.wait) { let k = 0; while (!o.wait() && k++ < 1500) await B.wait(5); }
    const t0 = performance.now(), times = [];
    for (let i = 0; i < n; i++) {
      while (performance.now() - t0 < i * gap) await B.wait(3);
      B.frame(0.016); const c = B.compose('app'), cx = (i % cols) * w, cy = Math.floor(i / cols) * (h + 4), s = Math.round(performance.now() - t0); times.push(s);
      x.drawImage(c, crop[0], crop[1], crop[2], crop[3], cx, cy, w - 4, h); x.fillStyle = '#ffd85a'; x.font = '18px Menlo'; x.fillText((s / 1000).toFixed(2), cx + 8, cy + 20);
    }
    const b = await new Promise((ok) => sh.toBlob(ok)); await fetch('/save?to=' + encodeURIComponent('bench/shots/' + name + '.png'), { method: 'POST', body: b }); return times;
  };
})();
