'use strict';
/* main.js - Meridian, a map-first theme for the gauge cluster of an iDrive 7 car. This file is the app around it: it
 * reads the car (feed.js), the phone's song, calls and turns (media.js, nav.js), decides what to show (model.js) and
 * hands that to the theme (theme.js), ten times a second; speed and revs go straight through.
 *
 * It never writes to the car. It comes when somebody has got in and the doors are shut, or with the ignition where the car says nothing about that.
 * Switched off, it stays until the driver has left the car or the cluster goes dark. It leaves, and BMW's own gauges are back, when the car says that nobody is in it, when the speed stops coming, when the
 * drawing service is gone, on "Stop theme" and on the Store's "Stop all". It also leaves the screen to another theme:
 * two at once would cover each other. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const mgu = require('./kit/mgu');
const clock = require('./kit/carclock');
const pack = require('./kit/pack');
const nav = require('./nav');
const { Feed } = require('./feed');
const { Media } = require('./media');
const { PhoneMap } = require('./phonemap');
const { Model, UNITS } = require('./model');
const { Start } = require('./start');
const { Theme } = require('./theme');
const { mono } = require('./motion');

const APP = 'meridian_cluster';
const SOCKET = process.env.HUD_CLUSTER_SOCKET || '/dev/shm/cluster-render/render.sock';
const COVERS = process.env.MERIDIAN_COVERS || '/var/cache/mediaramdisk/covers';
const TICK = 100;
const BORN = mono() - process.uptime() * 1000, UNIT = Math.max(0, os.uptime() - process.uptime());      // when the app itself began, and for how long the head unit had been up by then

function engine(c) {
  const log = c.log, set = (k) => c.settings.get(k), atlas = pack.open(path.join(__dirname, 'art')).json('atlas.json');
  /* up to 0.1.2 there was one setting for all units: who had chosen metric keeps it */
  const saved = c.settings.values || {}; if (saved.units !== undefined) { const metric = saved.units === 'metric'; delete saved.units; if (metric) UNITS.forEach((k) => c.settings.set(k, 'metric')); }
  let theme = null, timer = null, why = 'stopped', turns = null, phone = null, fails = 0, last = { rpm: null, over: false };

  /* ---------- the car and the phone ---------- */
  const safe = (name, f) => { try { f(); } catch (e) { fails++; if (fails < 20) log.error(name + ': ' + (e && e.stack || e)); } };
  const cruise = { known: () => (set('_cruise') === undefined ? null : set('_cruise') === 'us'), learned: (us) => { if (cruise.known() !== us) c.settings.set('_cruise', us ? 'us' : 'metric'); } };
  const feed = new Feed({ signals: c.signals, log, cruise, metric: () => model.metric(),
    onSpeed: () => { if (theme && theme.shown) safe('speed', () => theme.speed(model.speed())); },
    onRpm: () => { if (theme && theme.shown) safe('revs', () => { last = model.revs(); theme.revs(last); }); } });
  const media = new Media({ signals: c.signals, log, dir: COVERS, onCover: (picture, song) => { if (theme) safe('cover', () => theme.cover(picture, song.radio)); } });
  const map = new PhoneMap({ log, live: () => theme !== null && theme.live, drawn: () => (theme ? theme.mapper : { at: 0, there: true }) });
  const model = new Model({ feed, media, set, offset: () => clock.offset(), map: () => map.now(),
    nav: { phone: () => phone, next: () => (turns ? turns.view('route').show : null) } });
  const began = new Start({ log, app: BORN, unit: UNIT });
  safe('signals', () => feed.start());                       // first in the queue: speed and revs
  setImmediate(() => safe('signals', () => {
    turns = nav.start(c, log, { wanted: () => theme !== null && set('turns') !== 'off', onField: (src, name, v) => {
      if (src !== 'carplay') return;
      if (name === 'available' && !v) phone = null;
      if (name === 'entryButtonSetup') { const on = Number(v) > 0; if (on !== phone) log.info('phone: ' + (on ? 'connected' : 'not connected') + ' (' + v + ')'); phone = on; }
    } });
    media.start();
  }));

  /* ---------- the theme ---------- */
  function tick() {
    const now = mono(), was = fails;
    safe('tick', () => {
      feed.tick(); media.tick(); map.read(now); theme.ask(now, map.quiet(now), feed.came || theme.play !== null);      // the map is there when the light opens
      const no = theme.quarantine ? 'the cluster renderer has paused it' : !theme.ready ? 'no cluster renderer' : theme.missing ? 'the cluster renderer is too old' : theme.rival ? theme.rival + ' is on the cluster'
        : theme.rival === null && now - theme.readyAt < 1500 ? 'asking who else is on the cluster' : model.why(theme.shown && !theme.dark, theme.lit(now), theme.shown ? '' : theme.trouble);
      if (no !== why) { why = no; log.info(no ? 'theme: hidden, ' + no : 'theme: shown'); }
      began.tick(now, feed.isOn(), no, theme.shown && theme.there > 0);
      /* The light plays only where the driver can see it, and the cluster takes its screen back while a door is open. So the
       * goodbye comes with the button, the welcome when the doors are shut, and that one again if a door has cut it short */
      if (feed.bye && feed.resting()) { feed.bye = false; if (!no && !feed.ajar() && !feed.messages.on()) theme.leave(now); }
      if (theme.leaving && !no && feed.isOff() && !feed.messages.on(theme.play.at)) { theme.tick(now); if (theme.leaving) return; } else if (theme.leaving) theme.stay();
      if (theme.shown && feed.fresh && feed.isOff() && (theme.cut || feed.ajar())) { theme.again(); feed.came = true; return; }
      const first = !no && !theme.shown; theme.show(!no, feed.fresh && feed.standing() && !feed.ajar()); if (no) { if (theme.trouble) feed.fresh = false; return; }
      feed.came = false;                                     // one try each time somebody gets in
      theme.speed(model.speed());
      const r = model.revs(); if (first || r.rpm !== last.rpm || r.over !== last.over) { last = r; theme.revs(r); }       // the revs stopped coming, or the oil got warmer
      theme.apply(model.view(theme.greets ? theme.play.at || Infinity : undefined));      // what BMW said before the light began can wait until it is over
      if (!theme.play && feed.door.used) feed.fresh = false;      // and one light. It does not count when no door has been open yet: nobody was there to see it
    });
    if (fails === was) fails = 0; else if (fails > 30) { log.error('theme: stopped after too many errors'); stop(); }
  }
  let wanted = false, held = false;                          // held: "Stop all" is on, in this app or any other of the kit
  function start() { wanted = true; if (!held) begin(); label(); }
  function stop() { wanted = false; end(); label(); }
  function begin() {
    if (theme) return;
    fails = 0; why = '-'; theme = new Theme({ app: APP, socket: SOCKET, atlas, log }); media.again(); theme.connect();
    timer = setInterval(tick, TICK); log.info('theme: started');
  }
  function end() {
    if (!theme) return;
    clearInterval(timer); timer = null; const t = theme; theme = null; why = 'stopped';
    try { t.show(false); } catch (e) { /* the connection is gone */ }
    try { t.close(); } catch (e) { /* closed already */ }
    log.info('theme: stopped');
  }
  process.on('exit', end);

  /* ---------- the app's page on the central display ---------- */
  let screen = null;
  const named = (id) => id.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  function label() { if (screen) { screen.ui.text('BTN_TOGGLE', wanted ? 'Stop theme' : 'Start theme'); draw().catch(() => {}); } }
  if (c.onPanic) c.onPanic((on) => { held = !!on; if (on) end(); else if (wanted) begin(); label(); });
  function rows() {
    const m = map.now(), us = model.us('speed'), v = feed.speed(), k = us ? 1.609344 : 1, unit = us ? ' mph' : ' km/h', r = feed.report(), rpm = feed.rpm(), next = turns ? turns.view('route').show : null;
    const renderer = !theme ? (fs.existsSync(SOCKET) ? ['found', 1] : ['missing: install Maps on cluster from the Store', 2]) : theme.quarantine ? ['paused until the car is started again: ' + theme.quarantine, 2] : theme.missing ? ['too old: update it in the Store', 2] : theme.ready ? ['connected', 0] : fs.existsSync(SOCKET) ? ['connecting', 1] : ['missing: install Maps on cluster from the Store', 2];
    const picture = set('map') === 'off' ? ['off in the settings', 1] : !m.there ? ['Maps on cluster is not running', 2] : m.showing ? map.words() : m.blocked ? ['set Instrument cluster > Central display area to Map view', 2] : m.bmw ? ['BMW\'s own navigation is guiding', 1] : why ? ['comes with the theme', 1] : phone === false ? ['waiting for your phone', 1] : phone === null ? ['no word from CarPlay yet', 1] : ['phone connected, no map yet: start a route once', 1];
    return [['Theme', held ? ['stopped by "Stop all"', 1] : !theme ? ['stopped', 1] : theme.rival ? [named(theme.rival) + ' is on the cluster: stop it in its own app', 2] : why ? ['BMW\'s gauges are showing: ' + why, 1] : [feed.resting() ? 'on the cluster until you leave the car' : 'on the cluster', 0]], ['Cluster renderer', renderer], ['Phone map', picture],
      ['Speed, revs', [(v === null ? '-' : (v / k).toFixed(1) + unit + ' true, ' + model.speed().n + ' shown') + '     ' + (rpm === null ? '-' : Math.round(rpm) + ' rpm'), v === null ? 2 : 0]],
      ['From the car', [r.got.length + ' of ' + (r.got.length + r.not.length) + ' kinds of values', r.got.length ? 0 : 2]], ['Not seen yet', [r.not.join(', ') || 'nothing is missing', r.not.length ? 1 : 0]],
      ['Last start', [began.said || 'not seen yet', 0]],
      ['Song, turn, call', [[media.song ? 'song' + (media.found ? ' with cover' : '') : 'no song', next ? 'turn' + (next.kind === 'turn' ? '' : ' (' + next.kind + ')') : 'no turn', media.callState ? 'call: ' + media.callState : 'no call'].join(', '), 0]]];
  }
  async function draw() {
    if (!screen) return;
    if (!theme) await new Promise((ok) => map.read(mono(), ok));                                  // the theme's tick asks while it runs
    const t = screen.theme(), cv = screen.canvas(1600, 560).clear(t.bg), ink = t.text || '#ffffff', dim = t.dim || '#8a96a8', tone = [ink, '#e5b83a', '#ff7a66'];
    cv.text('Meridian ' + (c.spec && c.spec.version || ''), 60, 72, 44, ink, { literal: true, font: 'bold' });
    rows().forEach((r, i) => {
      const s = r[1][0], y = 136 + i * 54, cut = s.length > 118 ? s.lastIndexOf(' ', 118) : -1, two = cut > 0;      // a long line is set smaller, a very long one in two
      cv.text(r[0], 60, y, 30, dim, { literal: true });
      (two ? [s.slice(0, cut), s.slice(cut + 1, cut + 119)] : [s.slice(0, 118)]).forEach((l, k) => cv.text(l, 380, two ? y - 16 + k * 30 : y, s.length < 66 ? 32 : 24, tone[r[1][1]], { literal: true }));
    });
    await screen.ui.image('MAIN_GFX', cv);
  }
  function attach(ctx) {
    if (screen) return;
    screen = ctx;
    ctx.ui.onClick('BTN_TOGGLE', () => { if (wanted) stop(); else start(); });
    ctx.ui.onVisible((name, on) => { if (name === 'MAIN' && on) draw().catch(() => {}); });
    ctx.loop('MAIN', 1, draw); label();
  }
  return { start, stop, attach };
}

mgu.run({
  background(bg) { const e = engine(bg); if (bg.settings.get('autostart') !== 'off') e.start(); return e; },
  start(ctx) { (ctx.background || engine(ctx)).attach(ctx); }
});
