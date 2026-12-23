/* bake.js - draws every letter, number, icon and arrow the theme uses, at the exact size it is shown, into one grey
 * picture (the atlas) and saves it with its tables as apps/meridian_cluster/art/atlas.json. Open http://localhost:8078/bake
 * after changing anything here, then build the app again. /bake?icon makes only the app's icon, from bench/icon.svg.
 *
 * The car's drawing service has fonts of its own kind: a table that says where each character sits in the atlas. One
 * font here holds several sizes; a size other than the first has its characters shifted into Unicode's private area. */
(async function () {
  'use strict';
  const out = document.getElementById('out'), say = (s) => { out.textContent += '\n' + s; };
  const save = async (to, body) => (await (await fetch('/save?to=' + encodeURIComponent(to), { method: 'POST', body })).json());
  const blob = (cv, type, q) => new Promise((ok) => cv.toBlob(ok, type || 'image/png', q));

  /* ---------- the app's icon in the car's Apps menu: 140 x 140, the menu shows it pixel for pixel ----------
   * Drawn 16 times as large and brought down here: the browser's own edges have hardly a step between white and black,
   * and the slanted ones look like stairs. Each pixel takes in what lies up to one pixel around its middle. */
  const ic = document.getElementById('icon'), mark = new Image(); mark.src = '/bench/icon.svg'; await mark.decode();
  const shrink = (N, K) => {
    const L = N * K, big = document.createElement('canvas'); big.width = big.height = L; const b = big.getContext('2d'); b.drawImage(mark, 0, 0, L, L);
    const from = b.getImageData(0, 0, L, L).data, to = new ImageData(N, N), row = new Float32Array(N * L * 4), near = [];
    for (let i = -K; i < K; i++) near.push(1 - Math.abs(i + 0.5) / K);      // they add up to K
    for (let y = 0; y < L; y++) for (let x = 0; x < N; x++) for (let i = -K; i < K; i++) {
      const u = x * K + K / 2 + i; if (u < 0 || u >= L) continue;
      const p = (y * L + u) * 4, q = (y * N + x) * 4, a = from[p + 3] / 255 * near[i + K] / K; for (let c = 0; c < 3; c++) row[q + c] += from[p + c] * a; row[q + 3] += a;
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const s = [0, 0, 0, 0], q = (y * N + x) * 4;
      for (let i = -K; i < K; i++) { const v = y * K + K / 2 + i; if (v >= 0 && v < L) for (let c = 0; c < 4; c++) s[c] += row[(v * N + x) * 4 + c] * near[i + K] / K; }
      if (s[3] < 0.001) continue; for (let c = 0; c < 3; c++) to.data[q + c] = s[c] / s[3]; to.data[q + 3] = 255 * Math.pow(Math.min(1, s[3]), 1 / 1.5);      // light on dark: half covered has to look half as bright
    }
    return to;
  };
  ic.getContext('2d').putImageData(shrink(140, 16), 0, 0); await save('apps/meridian_cluster/icon.png', await blob(ic));
  if (location.search === '?icon') { say('icon.png\nDONE'); window.BAKED = true; return; }

  const src = await (await fetch('/prototype/js/cluster.js')).text();
  new Function(src.replace('window.Theme = Theme;', 'window.Theme = Theme; window.__H = { ICON, draw32, handset, LEAN, C, covers };'))();
  const { ICON, draw32, handset, LEAN, covers } = window.__H;
  const SAIRA = 'Saira', WIDE = '"Saira Wide"', EXO = '"Exo 2"';

  /* ---------- characters ---------- */
  const range = (a, b) => { const r = []; for (let c = a; c <= b; c++) r.push(c); return r; };
  const ASCII = range(32, 126), PUNCT = [0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e, 0x2022, 0x2026, 0x2039, 0x203a, 0x20ac, 0x2116, 0x2122];
  const LATIN = range(0xa1, 0xff).filter((c) => c !== 0xad).concat(range(0x100, 0x17f).filter((c) => c !== 0x149), [0x218, 0x219, 0x21a, 0x21b, 0x1e9e]);
  const CYR = [0x401, 0x402, 0x404, 0x405, 0x406, 0x407, 0x408, 0x409, 0x40a, 0x40b, 0x40e, 0x40f].concat(range(0x410, 0x44f), [0x451, 0x452, 0x454, 0x455, 0x456, 0x457, 0x458, 0x459, 0x45a, 0x45b, 0x45e, 0x45f, 0x490, 0x491]);
  const FULL = ASCII.concat(LATIN, PUNCT), SHORT = ASCII.concat([0xb0, 0xb7, 0x2013, 0x2026]);
  await Promise.all(['400 30px Saira', '500 30px Saira', '600 30px Saira', '700 30px Saira', '500 40px "Saira Wide"'].map((f) => document.fonts.load(f, 'Aő')).concat(['400 30px "Exo 2"', '500 30px "Exo 2"'].map((f) => document.fonts.load(f, 'Жї'))));
  for (const [f, s] of [['500 30px Saira', 'Aő'], ['400 30px Saira', 'Aő'], ['500 40px "Saira Wide"', '0'], ['500 30px "Exo 2"', 'Жї'], ['400 30px "Exo 2"', 'Жї']]) if (!document.fonts.check(f, s)) return say('A font did not load: ' + f);

  /* ---------- a sheet to pack into ---------- */
  const W = 2048, sheet = document.createElement('canvas'); sheet.width = W; sheet.height = 2048; const S = sheet.getContext('2d', { willReadFrequently: true });
  const jobs = [];                                          // { w, h, draw(ctx, x, y), put(x, y) }
  const tmp = document.createElement('canvas'); tmp.width = 700; tmp.height = 320; const T = tmp.getContext('2d', { willReadFrequently: true });
  function ink(draw, ox, oy) {                              // draws into the scratch sheet and finds what was touched
    T.setTransform(1, 0, 0, 1, 0, 0); T.clearRect(0, 0, 700, 320); T.save(); T.translate(ox, oy); draw(T); T.restore();
    const d = T.getImageData(0, 0, 700, 320).data; let x0 = 700, y0 = 320, x1 = -1, y1 = -1;
    for (let y = 0; y < 320; y++) for (let x = 0; x < 700; x++) if (d[(y * 700 + x) * 4 + 3] > 3) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : { x: x0 - ox, y: y0 - oy, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  /* ---------- fonts ---------- */
  const fonts = {}, sets = {};
  const font = (name, line, base) => { fonts[name] = { line, base, G: [], K: [] }; };
  function glyph(fname, code, adv, draw, coverage) {        // one picture of a font: draw() has its pen at 0,0 on the baseline
    const F = fonts[fname], b = ink(draw, 200, 200);
    const g = { code, x: 0, y: 0, w: b ? b.w : 0, h: b ? b.h : 0, left: b ? b.x : 0, top: b ? F.base + b.y : 0, adv: Math.round(adv) }; F.G.push(g);
    if (b) jobs.push({ w: b.w, h: b.h, gap: 1, draw: (c, x, y) => { c.save(); c.beginPath(); c.rect(x, y, b.w, b.h); c.clip(); c.globalAlpha = coverage || 1; c.translate(x - b.x, y - b.y); draw(c); c.restore(); }, put: (x, y) => { g.x = x; g.y = y; } });
    if (b && (g.top < 0 || g.top + g.h > F.line)) say(fname + ' ' + code.toString(16) + ' does not fit its line: ' + g.top + '..' + (g.top + g.h) + ' of ' + F.line);
    return g;
  }
  /* a size: chars from a web font. shift: added to the code of every character */
  function size(id, fname, shift, chars, wt, px, wide, o) {
    o = o || {}; const family = wide ? WIDE : SAIRA, css = (f) => wt + (wide ? ' expanded ' : ' ') + px + 'px ' + f, widths = {};
    sets[id] = { font: fname, shift }; T.setTransform(1, 0, 0, 1, 0, 0);
    for (const c of chars) {
      const s = String.fromCodePoint(c), f = css(c >= 0x400 && c < 0x500 ? EXO : family); T.font = f; const w = T.measureText(s).width; widths[c] = w;
      let adv = w, dx = 0;
      if (o.cell) { T.font = css(family); const cell = T.measureText('0').width * 0.98; adv = Math.round(s === '1' ? cell * 0.6 : cell); dx = (adv - w) / 2; }        // fixed cells, so the unit never moves
      glyph(fname, shift + c, adv, (ctx) => { ctx.font = f; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff'; ctx.fillText(s, dx, 0); });
    }
    if (o.kern) {                                           // pairs the web font moves by more than half a pixel
      T.font = css(family); const A = chars.filter((c) => c < 127 && c > 32);
      for (const a of A) for (const b of A) { const k = T.measureText(String.fromCodePoint(a, b)).width - widths[a] - widths[b]; if (Math.abs(k) >= 0.6) fonts[fname].K.push((shift + a) + ',' + (shift + b) + ':' + Math.round(k)); }
    }
  }
  /* a word as one character, greyer than the number before it */
  function word(code, s, wt, px, gap, coverage) { T.font = wt + ' ' + px + 'px ' + SAIRA; const w = T.measureText(s).width; glyph('N', code, gap + w, (c) => { c.font = wt + ' ' + px + 'px ' + SAIRA; c.fillStyle = '#fff'; c.fillText(s, gap, 0); }, coverage); }

  const D = Array.from('0123456789').map((c) => c.charCodeAt(0)), ch = (s) => Array.from(s).map((c) => c.charCodeAt(0)), PUA = 0xf0000;
  font('N', 150, 112); font('T1', 66, 49); font('T2', 42, 31); font('T3', 46, 34); font('T4', 36, 26);
  size('speed', 'N', PUA, D, 500, 130, true, { cell: true });
  size('n44', 'N', PUA + 0x100, D.concat(ch('.,')), 500, 44, true, { kern: true });
  size('n37', 'N', PUA + 0x200, D.concat(ch('-READYOF')), 500, 37, true, { kern: true });
  size('n33', 'N', PUA + 0x300, D.concat(ch('-.:,')), 500, 33, true, { kern: true });
  size('n27', 'N', PUA + 0x400, D.concat(ch(':')), 500, 27, true, { kern: true });
  size('n25', 'N', PUA + 0x500, D.concat(ch(':-')), 500, 25, true, { kern: true });
  size('exit', 'N', PUA + 0x600, D.concat(range(65, 90), ch('- ')), 600, 22, false, { kern: true });
  size('us38', 'N', PUA + 0x700, D, 700, 38, false); size('eu35', 'N', PUA + 0x800, D, 600, 35, false); size('eu29', 'N', PUA + 0x900, D, 600, 29, false);
  glyph('N', 32, 12, () => {});                             // the character the service falls back to

  const GREY = 0.64, UNITS = {}; let next = PUA + 0x1000;   // the grey of the units
  const unit = (id, s, px) => { UNITS[id + s] = next; word(next++, s, 500, px * 0.66, /^[°%]/.test(s) ? 2 : px * 0.2, GREY); };
  ['mi', 'ft', 'km', 'm', 'yd'].forEach((s) => unit('n44', s, 44)); ['°F', '°C'].forEach((s) => unit('n37', s, 37));
  ['mi', 'km', '°F', '°C', 'mpg', 'l/100 km', 'km/l', 'min'].forEach((s) => unit('n33', s, 33));

  size('t48', 'T1', 0, FULL.concat(CYR), 500, 48, false, { kern: true }); size('t35', 'T1', PUA, FULL.concat(CYR), 500, 35, false, { kern: true });
  size('t29', 'T2', 0, FULL.concat(CYR), 500, 29, false, { kern: true }); size('t27', 'T2', PUA, FULL.concat(CYR), 500, 27, false, { kern: true });
  size('a32', 'T3', 0, FULL.concat(CYR), 400, 32, false, { kern: true }); size('a27', 'T3', PUA, FULL.concat(CYR), 400, 27, false, { kern: true });
  size('a24', 'T4', 0, FULL.concat(CYR), 400, 24, false, { kern: true }); size('t24', 'T4', PUA, SHORT, 500, 24, false, { kern: true }); size('t22', 'T4', PUA + 0x100, SHORT.filter((c) => c < 0x100), 500, 22, false, { kern: true });

  /* ---------- arrows, in a box of 64 around 0,0. The road itself is grey, the way to go is bright ---------- */
  const GHOST = 0.26, ICONS = {};
  function man(name, ghost, way, tip, base, more) {
    const code = next++; ICONS[name] = code;
    const px = 62, draw = (c) => {
      const layer = (al, f) => { const l = document.createElement('canvas'); l.width = l.height = 80; const g = l.getContext('2d'); g.translate(40, 40); g.scale(px / 64, px / 64); g.lineWidth = 9; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = '#fff'; f(g); c.save(); c.globalAlpha *= al; c.drawImage(l, 0, -80); c.restore(); };
      if (ghost) layer(GHOST, (g) => { g.beginPath(); ghost(g); g.stroke(); });
      layer(1, (g) => { if (way) { g.beginPath(); way(g); g.stroke(); } if (tip) { g.beginPath(); g.moveTo(tip[0], tip[1]); g.lineTo(base[0], base[1]); g.lineTo(base[2], base[3]); g.closePath(); g.lineWidth = 4; g.stroke(); g.fill(); } if (more) more(g); });
    };
    glyph('N', code, 80, draw);
  }
  const flip = (f) => f && ((g) => { g.save(); g.scale(-1, 1); f(g); g.restore(); });
  function both(name, ghost, way, tip, base) { man(name + 'R', ghost, way, tip, base); man(name + 'L', flip(ghost), flip(way), [-tip[0], tip[1]], [-base[0], base[1], -base[2], base[3]]); }
  both('turn', (g) => { g.moveTo(-8, 28); g.lineTo(-8, -26); g.moveTo(-8, -8); g.lineTo(-29, -8); }, (g) => { g.moveTo(-8, 28); g.lineTo(-8, 4); g.quadraticCurveTo(-8, -8, 4, -8); g.lineTo(13, -8); }, [31, -8], [13, -23, 13, 7]);
  both('slight', (g) => { g.moveTo(-10, 28); g.lineTo(-10, -28); }, (g) => { g.moveTo(-10, 28); g.lineTo(-10, 12); g.quadraticCurveTo(-10, 4, -4, -2); g.lineTo(11, -17); }, [25, -31], [23, -8, 2, -29]);
  both('sharp', (g) => { g.moveTo(-14, 28); g.lineTo(-14, -28); }, (g) => { g.moveTo(-14, 28); g.lineTo(-14, -10); g.quadraticCurveTo(-14, -26, -3, -15); g.lineTo(9, -3); }, [24, 12], [1, 10, 22, -11]);
  both('fork', (g) => { g.moveTo(0, 28); g.lineTo(0, 12); g.quadraticCurveTo(0, 4, -5, -2); g.lineTo(-21, -21); }, (g) => { g.moveTo(0, 28); g.lineTo(0, 12); g.quadraticCurveTo(0, 4, 5, -2); g.lineTo(13, -11); }, [27, -27], [25, -4, 4, -23]);
  both('uturn', null, (g) => { g.moveTo(-14, 28); g.lineTo(-14, -8); g.arc(0, -8, 14, Math.PI, 0); g.lineTo(14, 6); }, [14, 26], [-1, 7, 29, 7]);
  man('straight', (g) => { g.moveTo(-27, 4); g.lineTo(27, 4); }, (g) => { g.moveTo(0, 28); g.lineTo(0, -12); }, [0, -31], [-15, -12, 15, -12]);
  man('follow', null, null, null, null, (g) => { g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 20, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill(); });
  const pin = (side) => (g) => { const x = side ? -side * 9 : 0; g.lineWidth = 6; g.beginPath(); g.moveTo(x, 27); g.bezierCurveTo(x - 6, 12, x - 18, 6, x - 18, -9); g.arc(x, -9, 18, Math.PI, 0); g.bezierCurveTo(x + 18, 6, x + 6, 12, x, 27); g.closePath(); g.stroke(); g.beginPath(); g.arc(x, -9, 6.5, 0, 7); g.fill(); if (side) { g.beginPath(); g.moveTo(side * 29, -9); g.lineTo(side * 17, -19); g.lineTo(side * 17, 1); g.closePath(); g.lineWidth = 3; g.stroke(); g.fill(); } };
  man('arrive', null, null, null, null, pin(0)); man('arriveR', null, null, null, null, pin(1)); man('arriveL', null, null, null, null, pin(-1));
  man('ferry', null, null, null, null, (g) => { g.lineWidth = 6; g.beginPath(); g.moveTo(-25, 2); g.lineTo(25, 2); g.lineTo(17, 17); g.lineTo(-17, 17); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(-13, 0); g.lineTo(-13, -13); g.lineTo(9, -13); g.lineTo(14, 0); g.moveTo(-4, -14); g.lineTo(-4, -25); g.stroke(); g.lineWidth = 4.5; g.beginPath(); g.moveTo(-29, 28); g.quadraticCurveTo(-22, 21, -14.5, 28); g.quadraticCurveTo(-7, 35, 0, 28); g.quadraticCurveTo(7, 21, 14.5, 28); g.quadraticCurveTo(22, 35, 29, 28); g.stroke(); });
  for (const side of ['R', 'L']) for (let i = 0; i < 8; i++) {             // roundabouts: exit every 45 degrees, clockwise from straight on. R: cars drive on the right
    const a = i * Math.PI / 4, dirX = Math.sin(a), dirY = -Math.cos(a), r = 12, cy = -3, end = Math.atan2(dirY, dirX), start = Math.PI / 2, ccw = side === 'R', back = i === 4;
    const tx = dirX * 29, ty = cy + dirY * 29, bx = dirX * 15, by = cy + dirY * 15, nx = -dirY * 12, ny = dirX * 12, shift = back ? (ccw ? -9 : 9) : 0;
    if (back) man('round' + side + i, (g) => { g.lineWidth = 8; g.arc(0, cy - 4, r, 0, 7); }, (g) => { g.lineWidth = 8; g.moveTo(9 * (ccw ? 1 : -1), 28); g.lineTo(9 * (ccw ? 1 : -1), 6); g.arc(0, cy - 4, r, ccw ? 0.86 : Math.PI - 0.86, ccw ? Math.PI - 0.86 : 0.86, ccw); }, [shift, 28], [shift - 11, 11, shift + 11, 11]);
    else man('round' + side + i, (g) => { g.lineWidth = 8; g.arc(0, cy, r, 0, 7); }, (g) => { g.lineWidth = 8; g.moveTo(0, 28); g.lineTo(0, cy + r); g.arc(0, cy, r, start, end, ccw); g.lineTo(bx, by); }, [tx, ty], [bx + nx, by + ny, bx - nx, by - ny]);
  }
  const small = (name, icon, px, coverage) => { ICONS[name] = next; glyph('N', next++, px, (c) => draw32(c, 0, -px, px, '#fff', ICON[icon]), coverage); };
  small('flake', 'flake', 26); small('flag', 'flag', 25, 0.83);
  // the mileage's icon, as large as the ones in the cells and a little greyer than its number, and the thin line under it
  ICONS.road = next; glyph('N', next++, 54, (c) => draw32(c, 1, -33, 44, '#fff', ICON.road), 0.84);
  [226, 258].forEach((w) => { ICONS['rule' + w] = next; glyph('N', next++, 0, (c) => { c.fillStyle = '#fff'; c.fillRect(4, 20, w, 2.4); }, 0.3); });
  ICONS.rule166 = next; glyph('N', next++, 0, (c) => { c.fillStyle = '#fff'; c.fillRect(1, 11, 166, 2.4); }, 0.3);      // and the line under the time

  /* ---------- cells: pictures the shaders colour ---------- */
  const cells = {};
  function cell(name, w, h, draw) { cells[name] = [0, 0, w, h]; jobs.push({ w, h, gap: 2, draw: (c, x, y) => { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); draw(c); c.restore(); }, put: (x, y) => { cells[name][0] = x; cells[name][1] = y; } }); }
  const words = (c, s, x, y, wt, px, wide, al) => { c.font = wt + (wide ? ' expanded ' : ' ') + px + 'px ' + (wide ? WIDE : SAIRA); c.textAlign = al || 'left'; c.fillStyle = '#fff'; c.fillText(s, x, y); };
  const pump = () => { const l = document.createElement('canvas'); l.width = l.height = 128; const g = l.getContext('2d'); g.scale(4, 4); g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round';      // the pump's window is a hole here
    g.beginPath(); g.roundRect(5, 3.4, 14.4, 25.2, 2.4); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.roundRect(8.2, 7, 8, 6.8, 1); g.fill(); g.globalCompositeOperation = 'source-over';
    g.lineWidth = 2.4; g.beginPath(); g.moveTo(19.4, 16); g.lineTo(21.6, 16); g.quadraticCurveTo(23.4, 16, 23.4, 18); g.lineTo(23.4, 22.6); g.quadraticCurveTo(23.4, 25.2, 25.6, 25.2); g.quadraticCurveTo(27.8, 25.2, 27.8, 22.6); g.lineTo(27.8, 11.6); g.lineTo(23.2, 6.8); g.stroke(); return l; };
  // a 44 px icon at 1,11
  const tall = (name, icon) => cell(name, 46, 56, (c) => { c.translate(0, 10); if (icon === 'fuel') { c.imageSmoothingQuality = 'high'; c.drawImage(pump(), 1, 1, 44, 44); } else draw32(c, 1, 1, 44, '#fff', ICON[icon]); });
  tall('range', 'fuel'); tall('outside', 'outside'); tall('icy', 'flake');
  cell('set', 46, 46, (c) => draw32(c, 1, 1, 44, '#fff', ICON.cruise));
  cell('oil', 50, 50, (c) => draw32(c, 1, 1, 48, '#fff', ICON.oil)); cell('water', 50, 50, (c) => draw32(c, 1, 1, 48, '#fff', ICON.water));
  cell('trip', 340, 26, (c) => { ['Trip', 'Driving time'].forEach((s, i) => words(c, s, 2 + i * 180, 19, 500, 22)); });
  cell('limit', 56, 30, (c) => { words(c, 'SPEED', 28, 12, 700, 14, false, 'center'); words(c, 'LIMIT', 28, 26, 700, 14, false, 'center'); });
  cell('revs', 392, 30, (c) => { for (let v = 1; v <= 7; v++) words(c, String(v), 25 + (v - 1) * 57, 25, 500, 27, true, 'center'); });
  // the name, for the moment the driver gets in: wide apart, and once more as its own glow, a quarter as large
  const NAME = Array.from('MERIDIAN'), PX = 54, GAP = PX * 0.46; T.setTransform(1, 0, 0, 1, 0, 0); T.font = '500 expanded ' + PX + 'px ' + WIDE;
  const wd = NAME.map((c) => T.measureText(c).width), nameW = Math.ceil((wd.reduce((a, b) => a + b, 0) + GAP * (NAME.length - 1)) / 2) * 2 + 4;
  const name = (c, x, y) => { x += (nameW - wd.reduce((a, b) => a + b, 0) - GAP * (NAME.length - 1)) / 2; NAME.forEach((ch, i) => { words(c, ch, x, y, 500, PX, true); x += wd[i] + GAP; }); };
  cell('word', nameW, 44, (c) => name(c, 0, 40));
  const SW = Math.ceil((nameW + 96) / 8) * 2, SH = 36; cell('wordsoft', SW, SH, (c) => { const l = document.createElement('canvas'); l.width = SW * 4; l.height = SH * 4; const g = l.getContext('2d'); g.filter = 'blur(11px)'; name(g, SW * 2 - nameW / 2, SH * 2 + 18); c.imageSmoothingQuality = 'high'; c.drawImage(l, 0, 0, SW, SH); });
  const phone = (name, r) => { const n = Math.ceil(r * 1.6 / 2) * 2; cell(name, n, n, (c) => { handset(c, n / 2, n / 2, r, 'rgba(0,0,0,0)', '#fff'); }); };
  phone('phone25', 24.84); phone('phone38', 38.48); phone('phone84', 84);
  const NOTE = (c) => { c.lineWidth = 2.2; c.beginPath(); c.moveTo(12.6, 22.4); c.lineTo(12.6, 8.4); c.lineTo(23.2, 6.2); c.lineTo(23.2, 20.2); c.stroke(); c.beginPath(); c.ellipse(9.9, 22.6, 3.2, 2.6, -0.3, 0, 7); c.fill(); c.beginPath(); c.ellipse(20.5, 20.4, 3.2, 2.6, -0.3, 0, 7); c.fill(); };
  const RADIO = (c) => { c.lineWidth = 2; c.beginPath(); c.arc(16, 16, 2.3, 0, 7); c.fill(); [6.2, 10.8].forEach((r) => [0, Math.PI].forEach((a) => { c.beginPath(); c.arc(16, 16, r, a - 0.72, a + 0.72); c.stroke(); })); };
  const tiles = {}, tile = (name, n, f) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); draw32(g, 0, 0, n, '#fff', f); const d = g.getImageData(0, 0, n, n).data, b = new Uint8Array(n * n); for (let i = 0; i < b.length; i++) b[i] = d[i * 4 + 3]; tiles[name + n] = b; };
  [226, 104, 54].forEach((n) => { tile('note', n, NOTE); tile('radio', n, RADIO); });

  /* ---------- pack: rows of falling height ---------- */
  jobs.sort((a, b) => b.h - a.h || b.w - a.w);
  let y = 0; const rows = [];
  for (const j of jobs) {                                   // the first row it fits into
    const w = j.w + j.gap, h = j.h + j.gap; let r = rows.find((q) => q.x + w <= W && h <= q.h && h > q.h * 0.55);
    if (!r) { r = { y, h, x: 0 }; rows.push(r); y += h; }
    j.draw(S, r.x, r.y); j.put(r.x, r.y); r.x += w;
  }
  const Hh = Math.ceil(y / 4) * 4; if (Hh > 2048) return say('too much for one atlas: ' + Hh);
  const d = S.getImageData(0, 0, W, Hh).data, px = new Uint8Array(W * Hh); for (let i = 0; i < px.length; i++) px[i] = d[i * 4 + 3];
  const zip = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const b64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
  const z = await zip(px), F = {};
  for (const n in fonts) F[n] = { line: fonts[n].line, base: fonts[n].base, glyphs: fonts[n].G.map((g) => g.code + ':' + [g.x, g.y, g.w, g.h, g.left, g.top, g.adv].join(',')).join(' '), kerning: fonts[n].K.join(' ') };
  const T8 = {}; for (const n in tiles) T8[n] = b64(await zip(tiles[n]));
  const art = { w: W, h: Hh, z: b64(z), fonts: F, sets, units: UNITS, icons: ICONS, cells, tiles: T8 };
  const r = await save('apps/meridian_cluster/art/atlas.json', JSON.stringify(art));

  const A = document.getElementById('atlas'); A.width = W; A.height = Hh; const ac = A.getContext('2d'), im = ac.createImageData(W, Hh); for (let i = 0; i < px.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = px[i]; im.data[i * 4 + 3] = 255; } ac.putImageData(im, 0, 0);
  await save('bench/shots/atlas.png', await blob(A));

  /* ---------- the pretend phone's covers ---------- */
  const C = covers();
  for (let i = 0; i < C.length; i++) { const c = document.createElement('canvas'); c.width = 600; c.height = 337; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 600, 337); g.drawImage(C[i], 131.5, 0, 337, 337); await save('bench/covers/' + i + '.jpg', await blob(c, 'image/jpeg', 0.9)); }
  say(JSON.stringify(r) + '\natlas ' + W + ' x ' + Hh + ', ' + (px.length / 1e6).toFixed(2) + ' million pixels, packed ' + Math.round(z.length / 1024) + ' KB\n' + Object.keys(F).map((n) => n + ': ' + fonts[n].G.length + ' glyphs, ' + fonts[n].K.length + ' pairs').join('\n') + '\nDONE');
  window.BAKED = true;
})().catch((e) => { document.getElementById('out').textContent += '\n' + (e && e.stack || e); });
