'use strict';
/* test.js - takes the app through everything a drive can bring and checks what the driver would read.
 *
 *   node bench/test.js              all of it, about ten minutes, on a bench of its own (port 8079)
 *   node bench/test.js titles stop  only the checks with these words in their names */
const http = require('http');
const path = require('path');
const { fork } = require('child_process');
const eyes = require('./eyes');
const { I } = require('./car');
const spec = require('../apps/meridian_cluster/app.json');

const PORT = 8079, want = process.argv.slice(2), tests = [], wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const test = (name, f, o) => tests.push({ name, f, o: o || {} });

/* ---------- the bench ---------- */
const call = (method, p, o) => new Promise((ok, no) => {
  const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: { 'content-type': 'application/json' } }, (res) => { const b = []; res.on('data', (d) => b.push(d)); res.on('end', () => { const s = Buffer.concat(b).toString(); try { ok(s ? JSON.parse(s) : null); } catch (e) { no(new Error(p + ': ' + s.slice(0, 300))); } }); });
  r.on('error', no); if (o) r.write(JSON.stringify(o)); r.end();
});
const car = (o) => call('POST', '/car', o), cr = (o) => call('POST', '/cr', o), app = (o) => call('POST', '/app', o), set = (o) => app({ set: o });
const still = (o) => car({ still: Object.assign({ kmh: 45, rpm: 1650 }, o) });
const look = async () => { const r = await call('GET', '/scene'), see = eyes(r.scene, r.now); see.app = r.app; see.page = r.page; see.shown = r.mapShown; see.stats = r.stats; see.refused = r.refused; return see; };
const show = (s) => { const c = Object.assign({}, s); ['alpha', 'stats', 'refused', 'app', 'moves'].forEach((k) => delete c[k]); return JSON.stringify(c); };

/* waits until f holds, or says what there was instead */
async function until(what, f, ms) {
  const end = Date.now() + (ms || 6000); let s;
  for (;;) { s = await look(); if (f(s)) return s; if (Date.now() > end) throw new Error('never came: ' + what + '\n      ' + show(s)); await wait(90); }
}
async function stays(what, f, ms) { const end = Date.now() + ms; while (Date.now() < end) { const s = await look(); if (!f(s)) throw new Error('did not last: ' + what + '\n      ' + show(s)); await wait(90); } }
/* what: { name: text | regular expression | null (not to be seen) | [text, color] }. page.<line>: the app's own page */
const fits = (s, w) => Object.keys(w).filter((k) => {
  const v = w[k], is = /^(on|dial|page)\./.test(k) ? s[k.split('.')[0]][k.slice(k.indexOf('.') + 1)] : s[k];
  if (v === null) return is !== undefined; if (Array.isArray(v) && typeof v[1] === 'string') return is !== v[0] || s.color[k] !== v[1];
  return v instanceof RegExp ? !v.test(String(is)) : typeof v === 'function' ? !v(is) : JSON.stringify(is) !== JSON.stringify(v);
});
async function reads(w, ms) {
  let bad = []; try { return await until('', (s) => { bad = fits(s, w); return !bad.length; }, ms); } catch (e) { throw new Error('should be ' + bad.map((k) => k + ' = ' + (w[k] instanceof RegExp || typeof w[k] === 'function' ? String(w[k]) : JSON.stringify(w[k]))).join(', ') + e.message.slice(e.message.indexOf('\n'))); }
}
const HOLE = '1190,660,260,60', BOX = '640,606,540,114';
const DRIVE = { theme: true, speed: '30', unit: 'mph', limit: '30', range: '312 mi', cruise: null, oil: ['214°F', 'ink'], water: ['203°F', 'ink'], flake: null, ready: null, outside: ['43°F', 'ink'], date: /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d+$/, time: /^1?\d:\d\d$/, hint: null, trip: null, average: null, driving: null,
  'big.title': null, 'big.sub': null, 'foot.title': ['Paper Lanterns', 'ink'], 'foot.sub': ['Mira Holt', 'dim'], arrow: '<turnR>', dist: '400 ft', exit: null, road: 'Harbor Ave', arrive: /^1?\d:\d\d$/, left: /^12 min · 8\.\d mi$/, flag: '<flag>', map: true, shown: true, holes: HOLE, 'dial.lim': 13, 'dial.live': 1, 'dial.grow': 1 };
const NOTHING = { theme: false, holes: '' };

/* ---------- the start ---------- */
test('start: everything an everyday drive shows', async () => { await still({}); await app({ restart: true }); await reads(DRIVE, 9000); });
test('start: not on the cluster before the speed comes', async () => { await car({ set: { missing: { speed: true } } }); await app({ restart: true }); await wait(1500); await stays('BMW’s own gauges', (s) => !s.theme, 2500); await car({ set: { missing: {} } }); await reads(DRIVE, 6000); });
test('start: without screens, as the car starts it', async () => { await app({ restart: true, noScreens: true }); await reads(DRIVE, 9000); await app({ restart: true, noScreens: false }); await reads(DRIVE, 9000); });
test('start: off in the settings, then the button', async () => {
  await set({ autostart: 'off' }); await wait(700); await app({ restart: true }); await wait(1500); await stays('BMW’s own gauges', (s) => !s.theme, 2000);
  await app({ click: 'BTN_TOGGLE' }); await reads(DRIVE); await app({ click: 'BTN_TOGGLE' }); await reads(NOTHING, 1500); await set({ autostart: 'on' }); await app({ click: 'BTN_TOGGLE' }); await reads(DRIVE);
});

/* ---------- settings ---------- */
test('settings: kilometers and Celsius', async () => {
  await set({ units: 'metric' }); await car({ set: { us: false } }); await still({ limit: 50, eco: 24.8 });
  await reads({ speed: '48', unit: 'km/h', limit: '50', range: '502 km', oil: '101°C', water: '95°C', outside: '6°C', dist: '130 m', left: /^12 min · 13\.\d km$/, date: /^[A-Z][a-z]{2} \d+ [A-Z][a-z]{2}$/ });
  await still({ limit: 120, map: false, phone: false, eco: 9.5 }); await reads({ limit: '120', average: '25 l/100 km', trip: / km$/, driving: / min$/ }, 8000);
  await still({ limit: 50, map: false, phone: false, eco: 24 }); await reads({ average: '9.8 l/100 km' }, 8000);
});
test('settings: true speed or as BMW shows it', async () => { await set({ speed: 'true' }); await reads({ speed: '28' }); await set({ speed: 'bmw' }); await reads({ speed: '30' }); });
test('settings: 24-hour clock', async () => {
  // the right hour, not only two digits: before midnight 11:59 has those as well. The arrival is 12 minutes away
  const hour = (...min) => (t) => min.some((m) => { const h = new Date(Date.now() + m * 60000).getHours(); return new RegExp('^' + (h < 10 ? '0' : '') + h + ':\\d\\d$').test(t); });
  await set({ clock: '24h' }); await reads({ time: hour(0), arrive: hour(11, 13) });
});
test('settings: no map', async () => {
  await set({ map: 'off' }); await reads({ map: false, hosted: false, 'big.title': 'Paper Lanterns', 'foot.title': null, trip: / mi$/, average: '24.8 mpg', hint: null, dist: '400 ft' });
  await set({ map: 'on' }); await reads(DRIVE);
});
test('settings: no turn card', async () => { await set({ turns: 'off' }); await reads({ dist: null, road: null, arrive: null, arrow: null, map: true }); await set({ turns: 'on' }); await reads(DRIVE); });
test('settings: no rev limit in the cold', async () => {
  await still({ oil: 20, water: 24 }); await reads({ 'dial.lim': 7, flake: '<flake>', oil: ['68°F', 'ice'], water: ['75°F', 'ice'] }); await set({ cold: 'off' }); await reads({ 'dial.lim': 13, flake: null, oil: ['68°F', 'ice'] }, 9000); await set({ cold: 'on' }); await reads({ 'dial.lim': 7, flake: '<flake>' }, 9000);
});
test('settings: no room for BMW’s messages', async () => {
  await still({ message: true }); await reads({ holes: HOLE + ' + ' + BOX, 'foot.title': null }); await still({ message: false }); await reads({ holes: HOLE, 'foot.title': 'Paper Lanterns' });
  await set({ messages: 'off' }); await still({ message: true }); await wait(800); await stays('no opening', (s) => s.holes === HOLE && s['foot.title'] === 'Paper Lanterns', 1500);
});
test('settings: only in Sport, only outside Sport', async () => {
  await still({ mode: 'COMFORT' }); await set({ modes: 'sport' }); await reads(NOTHING); await still({ mode: 'SPORT_DYNAMIC' }); await reads(DRIVE); await set({ modes: 'calm' }); await reads(NOTHING); await still({ mode: 'ECOPRO' }); await reads(DRIVE);
  await still({ mode: 'SPORT_DYNAMIC' }); await reads(NOTHING); await set({ modes: 'all' }); await reads(DRIVE);
});

/* ---------- the app's own page ---------- */
test('page: the phone’s map, with the theme stopped', async () => {
  const says = (t) => ({ 'page.Phone map': t }), OFF = 'comes with the theme';
  await reads(says('on the cluster')); await app({ click: 'BTN_TOGGLE' }); await reads(Object.assign({ theme: false, 'page.Theme': 'stopped' }, says(OFF)), 3000);
  await stays('Maps on cluster runs all the time', (s) => s.page['Phone map'] === OFF, 8000);                  // longer than one word from it is good for
  await cr({ map: { tool: false } }); await reads(says('Maps on cluster is not running'), 9000); await cr({ map: { tool: true } }); await reads(says(OFF), 4000);
  await set({ autostart: 'off' }); await wait(700); await app({ restart: true }); const s = await until('the page', (x) => x.page.Theme === 'stopped', 9000);
  if (s.page['Phone map'] !== OFF) throw new Error('the first page says: ' + s.page['Phone map']);
  await set({ autostart: 'on' }); await app({ click: 'BTN_TOGGLE' }); await reads(Object.assign({}, DRIVE, says('on the cluster')));
});

/* ---------- the engine ---------- */
test('engine: cold, and too many revs for it', async () => {
  await still({ oil: 20, water: 24, rpm: 2400 }); await reads({ 'dial.lim': 7, 'dial.over': 0, 'dial.rpm': (v) => Math.abs(v - 2.4) < 0.02, oil: ['68°F', 'ice'], flake: '<flake>' });
  await still({ oil: 20, water: 24, rpm: 4200 }); await reads({ 'dial.over': 1, oil: ['68°F', 'amber'], flake: null }); await still({ oil: 20, water: 24, rpm: 2400 }); await reads({ 'dial.over': 0, oil: ['68°F', 'ice'], flake: '<flake>' });
  await still({ oil: -12, water: -12 }); await reads({ 'dial.lim': 6, oil: ['10°F', 'ice'] }); await still({ oil: 81 }); await reads({ 'dial.lim': 13, flake: null, oil: ['178°F', 'ink'] }, 12000);
});
test('engine: hot, too hot', async () => { await still({ oil: 124, water: 113 }); await reads({ oil: ['255°F', 'amber'], water: ['235°F', 'amber'] }); await still({ oil: 133, water: 120 }); await reads({ oil: ['271°F', 'red'], water: ['248°F', 'red'] }); });
test('engine: standing still at a light, then off', async () => {
  await still({ kmh: 0, rpm: 0 }); await reads({ speed: '0', 'dial.live': 0.4, ready: 'READY', 'dial.rpm': 0 }); await still({ kmh: 0, rpm: 650 }); await reads({ 'dial.live': 1, ready: null });
  await still({ kmh: 0, rpm: 0, condition: 3 }); await reads(NOTHING); await stays('BMW’s own gauges', (s) => !s.theme, 1500); await still({ kmh: 0, rpm: 650, condition: 10 }); await reads({ theme: true, speed: '0', oil: '214°F' });
});
test('speed: over the limit, and through a hundred', async () => {
  await still({ kmh: 60, limit: 30 }); await reads({ speed: ['39', 'amber'] }); await still({ kmh: 47, limit: 30 }); await reads({ speed: ['31', 'ink'] });
  await still({ kmh: 160, limit: 0, rpm: 3000 }); await reads({ speed: '103', limit: '30' }); await still({ kmh: 0 }); await reads({ speed: '0' });
});
test('cruise control', async () => { await still({ cruise: 45 }); await reads({ cruise: ['45', 'green'] }); await still({ cruise: 45, cruiseOn: false }); await reads({ cruise: ['45', 'dim'] }); await still({ cruise: 0 }); await reads({ cruise: null }); });
test('a tank that runs low', async () => { await still({ fuel: 0.12 }); await reads({ range: ['312 mi', 'amber'] }); await still({ fuel: 0.14 }); await reads({ range: ['312 mi', 'ink'] }); });
test('ice on the road', async () => { await still({ out: 2.5 }); await reads({ outside: [/3[67]°F/.test('37°F') ? '37°F' : '36°F', 'ice'] }); await still({ out: -8 }); await reads({ outside: ['18°F', 'ice'] }); await still({ out: 21 }); await reads({ outside: ['70°F', 'ink'] }); });

/* ---------- phone, map, turns ---------- */
test('phone: nothing, connected, map, gone', async () => {
  await still({ phone: false, map: false, guided: false, turn: null }); await app({ restart: true }); await reads({ theme: true, 'big.title': 'Paper Lanterns', hint: 'Waiting for your phone', map: false, trip: / mi$/, dist: null }, 9000);
  await still({ phone: true, map: false, guided: false, turn: null }); await reads({ hint: null, 'big.title': 'Paper Lanterns' }); await still({ phone: true, map: true, guided: false, turn: null }); await reads({ map: true, 'big.title': null, 'foot.title': 'Paper Lanterns', trip: null, dist: null, hint: null }, 4000);
  await still({ phone: false, map: false, guided: false, turn: null }); await reads({ map: false, 'big.title': 'Paper Lanterns', 'foot.title': null, trip: / mi$/ }, 4000);
});
test('phone: connected but no map for 20 seconds', async () => { await still({ phone: false, map: false, guided: false, turn: null }); await wait(500); await still({ phone: true, map: false, guided: false, turn: null }); await wait(17000); await stays('no hint yet', (s) => s.hint === undefined, 1500); await reads({ hint: 'Start a route on your phone', 'big.title': 'Paper Lanterns' }, 4000); await still({}); await reads(DRIVE); });
test('phone: BMW’s own navigation has the map', async () => { await cr({ map: { bmwRoute: true } }); await reads({ map: false, 'big.title': 'Paper Lanterns', hint: null }); await cr({ map: { bmwRoute: false } }); await reads(DRIVE); });
test('phone: Maps on cluster stops and comes back', async () => { await cr({ map: { tool: false } }); await reads({ map: false, 'big.title': 'Paper Lanterns', hint: null }, 8000); await cr({ map: { tool: true } }); await reads(DRIVE); });
test('turns: Waze sends none', async () => { await car({ set: { app: 'waze' } }); await still({ app: 'waze' }); await reads({ dist: null, road: null, map: true, 'foot.title': 'Paper Lanterns' }); await still({}); await reads({ dist: '400 ft' }); });
test('turns: an exit and a long road name', async () => {
  await still({ turn: { type: 'exit', road: 'De Anza Boulevard / Sunnyvale-Saratoga Road', exit: '14B', big: true, d: 640 } }); await reads({ exit: 'EXIT 14B', 'on.plate': true, road: /^De Anz.*…$/, dist: '0.4 mi', arrow: '<slightR>' });
  await still({ turn: { type: 'left', road: '', exit: '', big: false, d: 900 } }); await reads({ exit: null, 'on.plate': null, road: null, dist: '0.6 mi', arrow: '<turnL>' });
});

/* ---------- songs and calls ---------- */
const song = (title, artist, more) => Object.assign({ title, artist, len: 214, art: 0, at: 20, radio: false }, more);
test('songs: a new one opens the card for six seconds', async () => {
  await still({ song: song('Northern Line', 'The Tidewater', { art: 1 }) }); await reads({ 'card.title': 'Northern Line', 'card.sub': 'The Tidewater', 'foot.title': null, 'on.card': true, 'on.card.cover': true });
  const t = Date.now(); await until('the card to close', (s) => !s.on.card && s['foot.title'] === 'Northern Line', 9000); if (Date.now() - t < 4500) throw new Error('the card was open for only ' + (Date.now() - t) + ' ms');
});
test('songs: titles of every kind', async () => {
  const long = 'Symphony No. 9 in D minor, Op. 125 "Choral": IV. Finale. Presto – Allegro assai – Alla marcia – Andante maestoso';
  for (const [title, artist, a, b] of [[long, long, /^Symphony No\. 9.*…$/, /^Symphony No\. 9.*…$/], ['Группа крови', 'Кино', /./, /./], ['Μια πόλη', 'Ελένη', 'Music', /^$|undefined/], ['夜に駆ける', 'YOASOBI', 'YOASOBI', /^$|undefined/], ['🔥🔥🔥', 'Mira Holt', 'Mira Holt', /^$|undefined/],
    ['Für Elise', 'Béla Bartók', 'Für Elise', 'Béla Bartók'], ['Łódź', 'Šarūnas', /dź$/, /ar.nas$/], ['1979', 'The Band', '1979', 'The Band'], ['Only a title', '', 'Only a title', /^$|undefined/], ['A\u0000B\u202e\nC', 'x\ty', /^A.*B.*C$/, /x.*y/], ['a'.repeat(3000), 'b'.repeat(3000), /^a+…$/, /^b+…$/]]) {
    await still({ map: true, song: song(title, artist) }); const s = await until(title.slice(0, 30), (x) => x['card.title'] !== undefined && (a instanceof RegExp ? a.test(x['card.title']) : x['card.title'] === a) && (b instanceof RegExp ? b.test(String(x['card.sub'])) : x['card.sub'] === b), 4000); if (s.cut) throw new Error('cut: ' + s.cut);
  }
  await still({ map: false, phone: false, guided: false, turn: null, song: song(long, long) }); let s = await reads({ 'big.title': /^Symphony No\. 9.*…$/ }); if (s.cut) throw new Error('cut: ' + s.cut);
  await still({ map: false, phone: true, song: song(long, long) }); s = await reads({ 'big.title': /^Symphony.*…$/, dist: '400 ft' }); if (s.cut) throw new Error('cut: ' + s.cut);
});
test('songs: radio, nothing, paused', async () => {
  await still({ song: { title: 'KEXP', artist: '90.3 FM', len: 0, at: 0, art: undefined, radio: true } }); await reads({ 'card.title': 'KEXP' }); await reads({ 'foot.title': 'KEXP', 'foot.sub': '90.3 FM', 'dial.song': -1 }, 9000);
  await still({ song: song('Paper Lanterns', 'Mira Holt'), playing: false }); await reads({ 'dial.pause': 1 }); await reads({ 'foot.title': ['Paper Lanterns', 'soft'] }, 9000); await still({ song: song('Paper Lanterns', 'Mira Holt') }); await reads({ 'dial.pause': 0, 'foot.title': ['Paper Lanterns', 'ink'] }, 9000);
});
test('calls: rings, talks, hangs up', async () => {
  await still({ call: { name: 'Anna Berg', t: -1 } }); await reads({ 'on.card': true, 'card.title': 'Anna Berg', 'card.sub': 'Incoming call', 'on.card.phone': true, 'on.card.cover': null });
  await still({ call: { name: 'Anna Berg', t: 1 } }); await reads({ 'on.card': null, 'foot.title': 'Anna Berg', 'foot.sub': /^0:\d\d$/, 'on.foot.phone': true, 'on.foot.cover': null }, 9000);
  await still({ call: null }); await reads({ 'foot.title': 'Paper Lanterns', 'on.foot.phone': null, 'on.foot.cover': true });
  await still({ call: { name: '', t: -1 }, map: false, phone: false, guided: false, turn: null }); await reads({ 'big.title': 'Phone call', 'big.sub': 'Incoming call', 'on.big.phone': true, 'on.big.cover': null }, 4000); await still({}); await reads(DRIVE);
});

/* ---------- what can go wrong ---------- */
test('trouble: the speed stops coming', async () => { await car({ set: { missing: { speed: true } } }); await reads(NOTHING, 6000); await car({ set: { missing: {} } }); await reads(DRIVE, 5000); });
test('trouble: “Stop all”', async () => {
  await app({ panic: true }); await reads(NOTHING, 1500); await stays('BMW’s own gauges', (s) => !s.theme, 1500); await app({ panic: false }); await reads(DRIVE); await app({ panic: true }); await reads(NOTHING, 1500); await app({ restart: true }); await wait(1500);
  await stays('BMW’s own gauges', (s) => !s.theme, 1500); await app({ panic: false }); await reads(DRIVE);
});
test('trouble: the drawing service restarts', async () => { await cr({ restart: 3000 }); await until('nothing', (s) => !s.theme, 2000); await reads(DRIVE, 12000); await cr({ cut: true }); await reads(DRIVE, 12000); }, { lines: /lost the cluster renderer/ });
test('trouble: a drawing service from before', async () => {
  await cr({ hello: { host_layout: 0, text: 0 } }); await cr({ cut: true }); await wait(1500); await stays('BMW’s own gauges', (s) => !s.theme, 3000); await cr({ hello: { host_layout: 1, text: 1 } }); await cr({ cut: true }); await reads(DRIVE, 12000);
}, { lines: /lost the cluster renderer|too old/ });
test('trouble: the drawing service has paused the app', async () => { try { await cr({ quarantine: true }); await reads(NOTHING, 3000); await stays('BMW’s own gauges', (s) => !s.theme, 6000); } finally { await cr({ quarantine: false }); } await reads(DRIVE, 40000); }, { lines: /lost the cluster renderer|paused/ });
test('trouble: another theme is on the cluster', async () => {
  await cr({ others: { cluster_themes: 6 } }); await reads(NOTHING, 6000); await stays('the other theme alone', (s) => !s.theme, 3000); await cr({ others: {} }); await reads(DRIVE, 6000);
  await cr({ others: { 'waze-on-cluster': 5, a_small_addition: 2, cluster_themes_2: 3 } }); await wait(4500); await stays('ours', (s) => s.theme, 2500);
  await cr({ others: { cluster_themes: 3, cluster_themes_2: 3 } }); await reads(NOTHING, 6000); await app({ restart: true }); await wait(1500); await stays('the other theme alone, from the start', (s) => !s.theme, 3000);
  await cr({ others: {} }); await reads(DRIVE, 6000);
});
test('trouble: the app crashes', async () => { await app({ crash: true }); await until('nothing', (s) => !s.theme && /ended/.test(s.app), 3000); await app({ restart: true }); await reads(DRIVE, 9000); }, { lines: /UNCAUGHT|the app ended/ });

/* what the driver misses when the car does not have a kind of signal. "": nothing at all */
const CARD = { dist: null, road: null, arrow: null, arrive: null, left: null, flag: null };
const LACKS = {
  'vehicle.CDS': { oil: null, water: null, 'dial.live': 0.4, 'dial.lim': 13 }, 'vehicle.Vehicle2': NOTHING, EnvironmentalInformation: { outside: null }, VehicleCondition: {}, VehicleInformation: {}, KombiIF: { range: null }, 'drivingexcitement.FES': {}, ResetLogic: {}, FASuS: {}, 'dass.TrafficSignRecognition': {},
  SignRecognitionFrontCamera: { limit: null, 'on.sign': null }, CheckControlMaster: {}, KombiInterface_2: {}, 'guiding.Guidance': CARD, GuidanceEventList: CARD, ProjectedModeGuiding: {}, CarPlayManager: (s) => true, HmiMediaState: (s) => true, MediaPlayer: (s) => true, ConnectivityAggregator: {}, VoiceCall: {} };
Object.keys(spec.interfaces || spec.signals).forEach((iface) => {
  const key = Object.keys(LACKS).filter((k) => iface.endsWith(k))[0];
  test('missing: a car without ' + iface.split('.').pop(), async () => {
    const lack = LACKS[key]; if (lack === undefined) throw new Error('nobody has said what is missing then');
    await app({ restart: true, gone: [iface] }); const w = typeof lack === 'function' ? { theme: true, speed: '30' } : lack === NOTHING ? NOTHING : Object.assign({}, DRIVE, lack);
    if (lack === NOTHING) { await wait(2500); await stays('BMW’s own gauges', (s) => !s.theme, 2000); } else { let s = await reads(w, 9000); if (typeof lack === 'function') { await wait(8000); s = await look(); } if (typeof lack === 'function') console.log('      then: ' + ['big.title', 'big.sub', 'foot.title', 'foot.sub', 'dist', 'road', 'arrive', 'left', 'hint'].filter((k) => s[k] !== undefined).map((k) => k + ' ' + s[k]).join(', ') + (s.map ? ', map' : ', no map')); }
    if (lack !== NOTHING) { await app({ gone: [], restart: true }); await reads(DRIVE, 9000); await app({ down: iface, on: true }); await wait(2500); const s = await look(); if (!s.theme && key !== 'vehicle.CDS') throw new Error('the theme left when it stopped'); await app({ down: iface, on: false }); await reads(DRIVE, 9000); }
    else await app({ gone: [], restart: true });
  });
});
test('nonsense from the car, in every signal', async () => {
  const junk = [null, undefined, '', 'SIGNAL_UNFILLED', NaN, -1, 1e99, 65535, 254, [], [null], {}, { value: null }, [[[]]], true, 'x'.repeat(5000), { list: 5 }, { list: [null, 7, { ccmId: {} }] }, { trafficSign: 'no', trafficSignRecognition: 3 }, { trafficSign: [null, { type: 7 }] }, { firstLineText: {}, secondLineText: 9 }, [{ key: 'TITLE' }, null, { value: 3 }],
    { speedVehicleCentreOfGravity: 'fast', actualValueRPMEngineCrankshaft: {}, temperatureEngineDrive: [], temperatureEngineOilDrive: '99', temperatureExterior: 'cold', fluidLevelFuelTank: -4, range: 'far', travelTime: -7, elapsed: 'x', total: -3 }, { state: { state: {} } }];
  const L = spec.interfaces || spec.signals, raw = []; Object.keys(L).forEach((i) => { const f = Object.keys(L[i]).filter((k) => k[0] !== '_').concat(L[i]._broadcasts || []); f.forEach((k) => junk.forEach((v) => raw.push([i, k, v]))); });
  await car({ raw }); await wait(3000); await car({ raw: raw.reverse() }); await wait(3000); const s = await look(); if (s.app !== 'running') throw new Error('the app ended'); await app({ restart: true }); await reads(DRIVE, 9000);
}, { lines: /./, after: 'nonsense' });

/* ---------- run ---------- */
(async () => {
  const server = fork(path.join(__dirname, 'server.js'), [], { env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: ['ignore', 'pipe', 'inherit', 'ipc'] }); let done = 0, bad = 0;
  server.stdout.on('data', () => {}); const over = (c) => { server.kill('SIGTERM'); setTimeout(() => process.exit(c), 1500); }; process.on('SIGINT', () => over(1));
  for (let i = 0; ; i++) { try { const s = await call('GET', '/scene'); if (s.app === 'running') break; } catch (e) { /* not up yet */ } if (i > 150) { console.log('the bench does not start'); return over(1); } await wait(200); }
  let failed = false; const base = {}; spec.settings.forEach((s) => { base[s.key] = s.default; });
  for (const t of tests.filter((x) => !want.length || want.some((w) => x.name.toLowerCase().indexOf(w.toLowerCase()) >= 0))) {
    const from = Date.now(); let why = '';
    try {
      if (failed) await app({ restart: true, gone: [], noScreens: false, panic: false }); failed = false;
      await cr({ map: { tool: true, bmwRoute: false, blocked: '' }, others: {} }); await car({ set: { us: true, app: 'apple', mode: 'COMFORT', missing: {} } }); await still({}); await set(base); await reads(DRIVE, 12000);
      const n = (await look()).refused, at = Date.now(); await t.f(); const s = await look(); if (s.refused !== n) why = 'the drawing service refused something';
      const log = (await call('GET', '/log?n=400')).filter((l) => l.at >= at && (l.l === 'error' || l.l === 'warn') && !(t.o.lines && t.o.lines.test(l.s))); if (log.length) why = 'in the log: ' + log.slice(0, 4).map((l) => l.s.slice(0, 300)).join(' | ');
    } catch (e) { why = e.message; }
    done++; if (why) { bad++; failed = true; } console.log((why ? 'FAIL ' : 'ok   ') + t.name + ' (' + ((Date.now() - from) / 1000).toFixed(1) + ' s)' + (why ? '\n      ' + why : ''));
    if (why) { const s = await call('GET', '/state'), said = (await call('GET', '/log?n=400')).filter((l) => l.at >= from).slice(-8); console.log('      the app: ' + s.app + said.map((l) => '\n        ' + l.l + ' ' + l.s.slice(0, 400)).join('')); }
  }
  console.log(done + ' checks, ' + bad + ' failed, the app on Node ' + (await call('GET', '/state')).node); over(bad ? 1 : 0);
})();
