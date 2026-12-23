/* film.js - helpers for looking at the app on the bench page: stills next to the prototype, and movements as strips of frames.
 *   await BENCH.st('name', { ...still }, { over, card, keep, ms })     app and prototype from the same frozen state
 *   await BENCH.gallery('name', [[label, still], ...], ms, { cols, crop })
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
