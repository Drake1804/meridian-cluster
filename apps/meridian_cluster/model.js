'use strict';
/* model.js - from what the car and the phone say to what the theme shows. Decisions only: nothing is drawn here.
 *
 *   model.why(on, lit, trouble)   '' while the theme may show, or the reason why BMW's own gauges are there. on: it is there now
 *   model.speed()   { n, fast }, asked with every new speed
 *   model.revs()    { rpm, over }, asked with every new rev value
 *   model.view()    everything else, about ten times a second */
const { turnOf } = require('./turns');
const { mono, clamp } = require('./motion');

const MILE = 1.609344;
const UNITS = ['unit_speed', 'unit_distance', 'unit_temp', 'unit_fuel'];      // the settings, each 'us' or 'metric'
const BLOCK = 500, FREE = 13;                                // the red part starts at block 13: 6,500
const TANK = 83;                                             // liters in the X5 xDrive40i, unless the setting says another size. The car sends only how many are left
const OIL = { min: -10, warm: 79, high: 122, max: 130, end: 138 }, WATER = { min: -10, warm: 72, high: 112, max: 118, end: 124 };
const ICE = [143, 208, 255], SILVER = [212, 218, 226], COPPER = [214, 152, 106], AMBER = [255, 172, 38], RED = [255, 70, 56];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const k01 = (v) => clamp(v, 0, 1);
const mix = (a, b, k) => a + (b - a) * k;
const blend = (a, b, k) => a.map((v, i) => mix(v, b[i], k01(k)));
const two = (n) => (n < 10 ? '0' : '') + n;
/* fuel use as text, from liters per 100 km. Just after a reset it can be absurd: then it stops at what the panel has room for */
const burn = (l, us) => (us ? Math.min(235.215 / l, 199.9).toFixed(1) : l < 19.95 ? l.toFixed(1) : String(Math.round(Math.min(l, 99))));
const mmss = (s) => { s = Math.max(0, Math.floor(s)); return s >= 3600 ? Math.floor(s / 3600) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60) : Math.floor(s / 60) + ':' + two(s % 60); };

/* BMW's own displays, the head-up display too, show a little more than the true speed the car reports */
const asBmw = (kmh) => (kmh < 0.5 ? 0 : kmh * 1.025 + Math.min(1.5, kmh * 0.3));

/* how many blocks of 500 revs the oil allows: from 3,000 when it is cold to all of them at 80 °C */
const allowed = (oil) => clamp(Math.floor((oil < 20 ? 3500 - (20 - oil) / 30 * 500 : 3500 + (oil - 20) / 60 * 3000) / BLOCK + 1e-6), 6, FREE);

/* a temperature on its scale: p along the line, the part it is in (0 cold, 1 right, 2 high), and a color if it means something */
function heat(c, K) {
  const cold = c < K.warm, high = c >= K.high;
  return { p: cold ? mix(0, 0.34, k01((c - K.min) / (K.warm - K.min))) : !high ? mix(0.34, 0.8, (c - K.warm) / (K.high - K.warm)) : mix(0.8, 1, k01((c - K.high) / (K.end - K.high))), part: cold ? 0 : high ? 2 : 1, color: c >= K.max ? 'red' : high ? 'amber' : cold ? 'ice' : '' };
}

/* the light of the right panel */
function light(oil, water) {
  if (oil === null && water === null) return SILVER;
  const o = oil === null ? 80 : oil, w = water === null ? 80 : water, k = k01((o - 20) / 60), c = k < 0.6 ? blend(ICE, SILVER, k / 0.6) : blend(SILVER, COPPER, (k - 0.6) / 0.4);
  return blend(blend(c, AMBER, Math.max((o - 118) / 5, (w - 109) / 4)), RED, Math.max((o - 127) / 4, (w - 115) / 4));
}

class Model {
  /* o: { feed, media, nav, set(key), offset(): minutes east of UTC or null, map(): phonemap.js's now() } */
  constructor(o) {
    this.o = o; this.num = null; this.calm = {}; this.blocks = null; this.count = null; this.openTill = 0;
    this.began = mono(); this.phone = null; this.phoneAt = 0; this.turn = null; this.goalAt = null; this.goalOf = null;
  }

  /* the driver's unit for speed, distance, temp or fuel: true mph, miles, °F, mpg; false km/h, km, °C, l/100 km */
  us(what) { return this.o.set('unit_' + what) !== 'metric'; }
  metric() { return UNITS.every((k) => this.o.set(k) === 'metric'); }

  /* Switched off, the theme stays until the driver has left, and it comes when somebody gets in: once each time, and only onto
   * a cluster that has settled. For the cluster may go dark at any moment, and the drawing service takes layers that came less
   * than ten seconds before that for the reason. Twice in ten minutes, and it locks the app out until the car has slept. So
   * after one such loss (trouble) the theme does not come onto a switched off car, and waits a little when it is started.
   * lit: for how many ms the cluster has been lit, -1 while it is dark */
  why(on, lit, trouble) {
    const F = this.o.feed, c = F.car, m = this.o.set('modes'), calm = Math.min(lit, mono() - F.turned);
    if (F.isOff()) {
      if (!F.resting()) return 'the car is off'; if (on) return ''; if (!F.came) return 'the car is off';
      if (trouble) return 'the car is off, and the cluster went dark a moment ago'; if (calm < 2000) return 'you have just got in';
    } else if (!on && trouble && calm < 5000) return 'the cluster went dark a moment ago';
    if (F.speed() === null) return 'no speed from the car';
    if (m === 'sport' && c.sport !== true) return 'only in Sport'; if (m === 'calm' && c.sport === true) return 'not in Sport';
    return '';
  }

  speed() {
    const kmh = this.o.feed.speed(), us = this.us('speed'); if (kmh === null) return { n: null, fast: false };
    const x = (this.o.set('speed') === 'true' ? kmh : asBmw(kmh)) / (us ? MILE : 1);
    if (this.num === null || Math.abs(x - this.num) > 0.6) this.num = Math.round(x);              // no flicker between two numbers
    const L = this.o.feed.car.limit, max = L ? L.value * (L.us === us ? 1 : us ? 1 / MILE : MILE) + (us ? 5 : 8) : Infinity;
    return { n: this.num, fast: this.num > max };
  }

  revs() {
    const rpm = this.o.feed.rpm(), b = this.free();
    return { rpm: rpm === null || rpm < 60 ? 0 : Math.min(rpm, 7000), over: rpm !== null && b < FREE && rpm > b * BLOCK + 40 };
  }

  free() {
    const oil = this.quiet('oil', this.o.feed.car.oil, 2);
    if (oil === null || this.o.set('cold') === 'off') { this.blocks = null; return FREE; }
    this.blocks = allowed(oil); return this.blocks;
  }

  /* a value that only turns round when it has moved by "turn": 79, 78, 79 stays 79 */
  quiet(key, v, turn) {
    const q = this.calm[key]; if (v === null) { delete this.calm[key]; return null; }
    if (!q) { this.calm[key] = { v, up: 0 }; return v; }
    const d = v - q.v; if (d !== 0 && (Math.sign(d) === q.up || q.up === 0 || Math.abs(d) >= turn)) { q.up = Math.sign(d); q.v = v; }
    return q.v;
  }

  clock(ms) {                                                // the time of day as the car shows it
    const off = this.o.offset(), d = new Date(ms + (off === null ? 0 : off * 60000)), g = (u, l) => (off === null ? l.call(d) : u.call(d)), D = Date.prototype;
    const h = g(D.getUTCHours, D.getHours), m = g(D.getUTCMinutes, D.getMinutes), day = DAYS[g(D.getUTCDay, D.getDay)], n = g(D.getUTCDate, D.getDate), mon = MONTHS[g(D.getUTCMonth, D.getMonth)];
    return { time: (this.o.set('clock') === '24h' ? two(h) : h % 12 || 12) + ':' + two(m), date: this.metric() ? day + ' ' + n + ' ' + mon : day + ', ' + mon + ' ' + n };
  }

  view() {
    const now = mono(), wall = Date.now(), F = this.o.feed, c = F.car, on = (k) => this.o.set(k) !== 'off', V = {};
    const us = V.us = { speed: this.us('speed'), distance: this.us('distance'), temp: this.us('temp'), fuel: this.us('fuel') };
    const deg = (t) => String(Math.round(us.temp ? t * 1.8 + 32 : t)), far = (km) => { const x = us.distance ? km / MILE : km; return x < 99.95 ? x.toFixed(1) : String(Math.round(x)); };
    V.limit = c.limit ? { n: c.limit.value, us: c.limit.us } : null;

    // left panel
    const part = c.liters === null ? null : k01(c.liters / (Number(this.o.set('tank_l')) || TANK)), low = part !== null && part < 0.13;
    V.range = c.rangeKm === null ? null : { num: String(Math.round(us.distance ? c.rangeKm / MILE : c.rangeKm)), fill: part, low };
    V.fuel = c.average === null ? null : burn(c.average, us.fuel);
    const setUs = F.cruiseIn(us.speed);
    V.cruise = c.cruise ? { num: String(Math.round(setUs === us.speed ? c.cruise.set : us.speed ? c.cruise.set / MILE : c.cruise.set * MILE)), on: c.cruise.on } : null;

    // right panel
    const oil = this.quiet('oil', c.oil, 2), water = this.quiet('water', c.water, 2);
    V.oil = oil === null ? null : Object.assign({ num: deg(oil) }, heat(oil, OIL)); V.water = water === null ? null : Object.assign({ num: deg(water) }, heat(water, WATER));
    V.free = this.free(); V.light = light(oil, water);
    const rpm = F.rpm(), rest = F.resting(); V.off = rpm === null || rpm < 400; V.word = rest ? 'OFF' : V.off && rpm !== null && c.condition === 10 ? 'READY' : '';

    // foot line. Of the miles only full ones, as an odometer counts
    V.mileage = c.mileage === null ? null : String(Math.floor(us.distance ? c.mileage / MILE : c.mileage)).replace(/\B(?=(\d{3})+$)/g, ',');
    const out = this.quiet('out', c.outside, 1), t = this.clock(wall);
    V.outside = out === null ? null : { num: deg(out), icy: out <= 3 }; V.time = t.time; V.date = t.date;
    V.trip = [far(F.trip.km), String(Math.floor(F.trip.ms / 60000))];
    V.message = on('messages') && F.messages.on();

    // the phone's map
    const map = this.o.map(), wanted = on('map');
    V.window = wanted; V.map = wanted && map.showing; V.size = V.map ? map.size : null;
    if (this.phone !== this.o.nav.phone()) { this.phone = this.o.nav.phone(); this.phoneAt = now; }

    // song and call
    const M = this.o.media, song = M.song, call = M.call(), p = song ? M.time() : null;
    V.song = song ? { key: song.key, title: song.title, artist: song.artist, radio: song.radio, playing: M.playing(), at: p ? p.at : 0, len: p ? p.len : 0 } : null;
    if (this.count === null) this.count = M.count; else if (M.count !== this.count) { this.count = M.count; this.openTill = now + 6000; }
    V.call = call ? { title: call.name || 'Phone call', sub: call.state === 'ringing' ? 'Incoming call' : call.state === 'dialing' ? 'Calling' : call.state === 'held' ? 'On hold' : mmss(call.s), ring: call.state === 'ringing' } : null;
    V.card = V.map && !V.message && (now < this.openTill || !!(call && /ing$/.test(call.state)));

    V.turn = on('turns') ? this.next(this.o.nav.next(), now, wall, far) : null;
    // what to say while the map is not there
    V.hint = !wanted || rest || V.map || !map.there ? '' : this.phone !== true ? (now - this.began < 60000 ? 'Waiting for your phone' : '') : now - this.phoneAt > 20000 && !map.bmw && !V.turn ? 'Start a route on your phone' : '';
    return V;
  }

  /* The next turn. The phone counts down in steps; between two of them the card goes on filling with the way the car has made. */
  next(m, now, wall, far) {
    const t = turnOf(m, this.us('distance')); if (!t) { this.turn = null; return null; }
    const id = [t.icon, t.road, t.exit].join('|'), was = this.turn, km = this.o.feed.trip.km;
    if (!was || was.id !== id || was.m !== t.m) this.turn = { id, m: t.m, km };
    const gone = Math.max(0, km - this.turn.km) * 1000, d = t.m === null ? null : Math.max(0, t.m - gone);
    const g = this.o.feed.car.goal; if (g !== this.goalOf) { this.goalOf = g; this.goalAt = g.s === null ? null : wall - (now - g.at) + g.s * 1000; }
    const left = [], way = t.dtd !== null && t.m !== null ? t.dtd + d : g.m;
    if (this.goalAt !== null) { const min = Math.max(1, Math.round((this.goalAt - wall) / 60000)); left.push(min < 60 ? min + ' min' : Math.floor(min / 60) + ' h ' + two(min % 60)); }
    if (way !== null && way > 0) left.push(far(way / 1000) + (this.us('distance') ? ' mi' : ' km'));
    return { icon: t.icon, dist: t.dist, unit: t.unit, exit: t.exit, road: t.road, near: d === null ? 0 : k01(1 - d / (t.long ? 800 : 320)), at: this.goalAt === null ? '' : this.clock(this.goalAt).time, left: left.join(' · ') };
  }
}

module.exports = { Model, UNITS, heat, light, allowed, asBmw, burn, mmss, OIL, WATER, FREE, COLORS: { ICE, SILVER, COPPER, AMBER, RED } };
