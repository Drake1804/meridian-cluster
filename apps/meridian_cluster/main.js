'use strict';
/* main.js - Meridian, a map-first theme for the gauge cluster of an iDrive 7 car. This file is the app around it: it
 * reads the car (feed.js), the phone's song, calls and turns (media.js, nav.js), decides what to show (model.js) and
 * hands that to the theme (theme.js), ten times a second; speed and revs go straight through.
 *
 * It never writes to the car. The theme leaves, and BMW's own gauges are back, when the car is switched off, when the
 * speed stops coming, when the drawing service is gone, on "Stop theme" and on the Store's "Stop all". It also leaves
 * the screen to another theme: two at once would cover each other. */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const clock = require('./kit/carclock');
const pack = require('./kit/pack');
const nav = require('./nav');
const { Feed } = require('./feed');
const { Media } = require('./media');
const { Model } = require('./model');
const { Theme } = require('./theme');
const { mono } = require('./motion');

const APP = 'meridian_cluster';
const SOCKET = process.env.HUD_CLUSTER_SOCKET || '/dev/shm/cluster-render/render.sock';
const COVERS = process.env.MERIDIAN_COVERS || '/var/cache/mediaramdisk/covers';
const MAP_STATUS = process.env.MERIDIAN_MAP_STATUS || '/run/waze-on-cluster/status.json';      // written once a second by Maps on cluster
const TICK = 100;

function engine(c) {
  const log = c.log, set = (k) => c.settings.get(k), atlas = pack.open(path.join(__dirname, 'art')).json('atlas.json');
  let theme = null, timer = null, why = 'stopped', turns = null, phone = null, fails = 0, last = { rpm: null, over: false };
  const map = { v: null, seen: 0, at: -1e9, asked: -1e9, busy: false };

  /* ---------- what Maps on cluster says about the phone's map ---------- */
  function readMap(now, done) {                                // done, if given, is called in any case: with news or without
    const end = () => { map.busy = false; if (done) done(); };
    if (map.busy || now - map.asked < 900) { if (done) done(); return; }
    map.busy = true; map.asked = now;
    fs.stat(MAP_STATUS, (e, st) => {
      if (e || st.mtime.getTime() === map.seen) return end();                                    // nobody has written it since
      fs.readFile(MAP_STATUS, 'utf8', (e2, s) => { try { if (!e2) { map.v = JSON.parse(s); map.seen = st.mtime.getTime(); map.at = mono(); } } catch (e3) { /* half written: next time */ } end(); });
    });
  }
  function mapNow() {
    const v = mono() - map.at < 5000 && map.v !== null && typeof map.v === 'object' ? map.v : null;
    return { there: !!v, showing: !!(v && v.state === 'showing' && theme && theme.live), bmw: !!(v && v.bmw_route), blocked: v && v.turn_card_blocked ? String(v.turn_card_blocked) : '' };
  }

  /* ---------- the car and the phone ---------- */
  const safe = (name, f) => { try { f(); } catch (e) { fails++; if (fails < 20) log.error(name + ': ' + (e && e.stack || e)); } };
  const feed = new Feed({ signals: c.signals, log, metric: () => set('units') === 'metric',
    onSpeed: () => { if (theme && theme.shown) safe('speed', () => theme.speed(model.speed())); },
    onRpm: () => { if (theme && theme.shown) safe('revs', () => { last = model.revs(); theme.revs(last); }); } });
  const media = new Media({ signals: c.signals, log, dir: COVERS, onCover: (picture, song) => { if (theme) safe('cover', () => theme.cover(picture, song.radio)); } });
  const model = new Model({ feed, media, set, offset: () => clock.offset(), map: mapNow,
    nav: { phone: () => phone, next: () => (turns ? turns.view('route').show : null) } });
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
      feed.tick(); media.tick(); readMap(now); theme.ask(now);
      const no = theme.quarantine ? 'the cluster renderer has paused it' : !theme.ready ? 'no cluster renderer' : theme.missing ? 'the cluster renderer is too old' : theme.rival ? theme.rival + ' is on the cluster'
        : theme.rival === null && now - theme.readyAt < 1500 ? 'asking who else is on the cluster' : model.why();
      if (no !== why) { why = no; log.info(no ? 'theme: hidden, ' + no : 'theme: shown'); }
      const first = !no && !theme.shown; theme.show(!no); if (no) return;
      theme.speed(model.speed());
      const r = model.revs(); if (first || r.rpm !== last.rpm || r.over !== last.over) { last = r; theme.revs(r); }       // the revs stopped coming, or the oil got warmer
      theme.apply(model.view());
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
    const m = mapNow(), us = set('units') !== 'metric', v = feed.speed(), k = us ? 1.609344 : 1, unit = us ? ' mph' : ' km/h', r = feed.report(), rpm = feed.rpm(), next = turns ? turns.view('route').show : null;
    const renderer = !theme ? (fs.existsSync(SOCKET) ? ['found', 1] : ['missing: install Maps on cluster from the Store', 2]) : theme.quarantine ? ['paused until the car is started again: ' + theme.quarantine, 2] : theme.missing ? ['too old: update it in the Store', 2] : theme.ready ? ['connected', 0] : fs.existsSync(SOCKET) ? ['connecting', 1] : ['missing: install Maps on cluster from the Store', 2];
    const picture = set('map') === 'off' ? ['off in the settings', 1] : !m.there ? ['Maps on cluster is not running', 2] : m.showing ? ['on the cluster', 0] : m.blocked ? ['set Instrument cluster > Central display area to Map view', 2] : m.bmw ? ['BMW\'s own navigation is guiding', 1] : why ? ['comes with the theme', 1] : phone === false ? ['waiting for your phone', 1] : phone === null ? ['no word from CarPlay yet', 1] : ['phone connected, no map yet: start a route once', 1];
    return [['Theme', held ? ['stopped by "Stop all"', 1] : !theme ? ['stopped', 1] : theme.rival ? [named(theme.rival) + ' is on the cluster: stop it in its own app', 2] : why ? ['BMW\'s gauges are showing: ' + why, 1] : ['on the cluster', 0]], ['Cluster renderer', renderer], ['Phone map', picture],
      ['Speed, revs', [(v === null ? '-' : (v / k).toFixed(1) + unit + ' true, ' + model.speed().n + ' shown') + '     ' + (rpm === null ? '-' : Math.round(rpm) + ' rpm'), v === null ? 2 : 0]],
      ['From the car', [r.got.length + ' of ' + (r.got.length + r.not.length) + ' kinds of values', r.got.length ? 0 : 2]], ['Not seen yet', [r.not.join(', ') || 'nothing is missing', r.not.length ? 1 : 0]],
      ['Song, turn, call', [[media.song ? 'song' + (media.found ? ' with cover' : '') : 'no song', next ? 'turn' + (next.kind === 'turn' ? '' : ' (' + next.kind + ')') : 'no turn', media.callState ? 'call: ' + media.callState : 'no call'].join(', '), 0]]];
  }
  async function draw() {
    if (!screen) return;
    if (!theme) await new Promise((ok) => readMap(mono(), ok));                                  // the theme's tick asks while it runs
    const t = screen.theme(), cv = screen.canvas(1600, 560).clear(t.bg), ink = t.text || '#ffffff', dim = t.dim || '#8a96a8', tone = [ink, '#e5b83a', '#ff7a66'];
    cv.text('Meridian ' + (c.spec && c.spec.version || ''), 60, 72, 44, ink, { literal: true, font: 'bold' });
    rows().forEach((r, i) => { const s = r[1][0], big = s.length < 66; cv.text(r[0], 60, 146 + i * 60, 30, dim, { literal: true }); cv.text(big ? s : s.slice(0, 130), 380, 146 + i * 60, big ? 32 : 24, tone[r[1][1]], { literal: true }); });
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
