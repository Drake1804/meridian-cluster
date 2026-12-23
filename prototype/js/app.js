/* Page wiring: turns the simulated car into what the theme shows, and the buttons into drives. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const { MPH, RED, TOP } = window.ENGINE;
  const stage = $('stage'), stick = $('stick'), mapEl = $('map'), ui = $('ui'), ctx = ui.getContext('2d');

  let map, sim;
  const theme = new window.Theme();
  const set = { mode: 'comfort', app: 'apple', look: 'dark', units: 'us', zones: false, scene: 'cold' };
  let running = !matchMedia('(prefers-reduced-motion: reduce)').matches;

  const NOW = {
    city: 'Everyday. Warm engine, a route running, music playing.',
    cold: 'Cold start at {34 °F|1 °C}. The frosted blocks are revs to stay out of. They go out as the oil warms, here 12 times faster than in a real car.',
    highway: 'Highway. Cruise is set, the exit is coming up.',
    connect: 'No phone yet, so the radio has the middle. CarPlay connects in five seconds.',
    light: 'Rolling up to a red light. The engine will switch off, then start again.',
    hot: 'Oil held at {262 °F|128 °C}. Push the oil slider further to see red.'
  };
  const about = (name) => (name === 'light' && set.mode === 'sport' ? 'Rolling up to a red light. In Sport a BMW leaves its engine running, so the revs only drop to idle.' : NOW[name]);

  /* ---------- car -> what the theme shows ---------- */
  const LIMIT_EU = { 25: 40, 30: 50, 35: 60, 40: 60, 45: 70, 65: 110 };
  function distText(m, us) {
    if (us) { const mi = m / 1609.34; return mi >= 0.095 ? mi.toFixed(1) + ' mi' : Math.max(50, Math.round(m * 3.281 / 50) * 50) + ' ft'; }
    return m >= 950 ? (m / 1000).toFixed(1) + ' km' : Math.max(10, Math.round(m / (m > 250 ? 50 : 10)) * (m > 250 ? 50 : 10)) + ' m';
  }
  const hm = (s) => { const h = Math.floor(s / 3600) % 12 || 12, m = Math.floor(s / 60) % 60; return h + ':' + String(m).padStart(2, '0'); };

  function model(dt) {
    const us = set.units === 'us', n = sim.near || sim.next(), leg = map.at(sim.s).leg, mph = (map.route.legs[leg] || map.route.legs[1]).mph;
    const left = (sim.turns[5].s + 900 - sim.s + sim.len * 2) % sim.len + 9200, secs = left / 14.6;
    const dist = us ? (left / 1609.34).toFixed(1) + ' mi' : (left / 1000).toFixed(1) + ' km';
    const song = sim.radio ? window.RADIO : window.SONGS[sim.song];
    return {
      us, dt, snap: sim.snap, zones: set.zones, boot: sim.boot, hasMap: sim.phone,
      speed: us ? sim.v / MPH : sim.v * 3.6, limit: us ? mph : LIMIT_EU[mph], cruise: sim.cruise ? (us ? sim.cruise : Math.round(sim.cruise * 1.609)) : 0,
      fuel: sim.fuel, range: sim.fuel * 440 * (us ? 1 : 1.609), mileage: Math.floor((us ? 24318 : 39137) + sim.trip * (us ? 1 : 1.609)),
      rpm: sim.rpm, red: RED, top: TOP, coldLimit: window.coldLimit(sim.oil), gear: sim.pos === 'P' ? 'P' : 'D' + sim.gear, oilC: sim.oil, waterC: sim.water, engineOff: sim.stopped,
      outC: sim.outside, clock: hm(sim.clock), date: us ? 'Tue, Dec 22' : 'Tue 22 Dec', trip: (us ? sim.trip : sim.trip * 1.609).toFixed(1), eco: us ? '24.8' : '9.5', tripTime: String(Math.round(31 + sim.t / 60)),
      song: { title: song.title, artist: song.artist, len: song.len, art: song.art, at: sim.songAt }, songNew: sim.songNew || 0, playing: sim.playing,
      call: sim.call, message: sim.message, blink: sim.blink, belt: sim.belt > 0, letter: sim.pos === 'P' ? 'P' : 'D', mode: set.mode.toUpperCase(),
      turn: !sim.guided || set.app === 'waze' || !n.turn ? null : { type: n.turn.type, road: n.turn.road, exit: n.turn.exit, big: n.turn.big, d: n.d, dist: distText(n.d, us) },
      eta: { at: hm(sim.clock + secs), left: Math.max(1, Math.round(secs / 60)) + ' min · ' + dist }
    };
  }

  /* ---------- size ---------- */
  let px = 1;
  function layout() {
    if (stick.classList.contains('on')) {
      const w = innerWidth, h = innerHeight, side = h > w * 1.15, a = side ? h : w, b = side ? w : h, fw = Math.min(a, b * 8 / 3);
      stick.style.setProperty('--fw', fw + 'px'); stick.style.setProperty('--fh', fw * 3 / 8 + 'px'); stick.style.setProperty('--ft', side ? '90deg' : '0deg');
    }
    const w = stage.clientWidth, d = Math.min(2, devicePixelRatio || 1);
    px = w * d / 1920;
    ui.width = Math.round(1920 * px); ui.height = Math.round(720 * px);
  }

  /* ---------- sliders ---------- */
  const real = (k, x) => (sim.held[k] === null ? x : sim.held[k]);        // a scene can hold a value too, not only a hand on the slider
  const LEV = {
    speed: { get: () => real('speed', sim.v) / MPH, hold: (x) => { sim.held.speed = x * MPH; }, say: (x) => (set.units === 'us' ? Math.round(x) + ' mph' : Math.round(x * 1.609) + ' km/h') },
    rpm: { get: () => real('rpm', sim.rpm), hold: (x) => { sim.held.rpm = x; }, say: (x) => (Math.round(x / 50) * 50).toLocaleString('en-US') },
    oil: { get: () => real('oil', sim.oil), hold: (x) => { sim.held.oil = x; }, say: (x) => (set.units === 'us' ? Math.round(x * 1.8 + 32) + ' °F' : Math.round(x) + ' °C') }
  };
  let tick = 0;
  function levers() {
    let any = false;
    for (const k in LEV) {
      const el = $(k), held = sim.held[k] !== null, v = LEV[k].get(), s = LEV[k].say(v); any = any || held;
      el.value = v;
      el.style.setProperty('--p', (el.value - el.min) / (el.max - el.min) * 100 + '%');
      if ($(k + 'Out').textContent !== s) $(k + 'Out').textContent = s;
      el.setAttribute('aria-valuetext', s);
      el.parentElement.classList.toggle('held', held);
    }
    $('free').disabled = !any;
  }

  /* ---------- drives and events ---------- */
  const pressed = (name) => document.querySelectorAll('.fn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.do === name)));
  function say(s) { $('now').textContent = s.replace(/\{(.*?)\|(.*?)\}/g, set.units === 'us' ? '$1' : '$2'); }
  function play(on) { running = on; $('play').textContent = on ? 'Pause' : 'Play'; }
  function scene(name, quiet) {
    set.scene = name; sim.reset(name); sim.near = sim.next();
    pressed(name); say(about(name));
    if (!quiet) play(true);
  }
  function act(name) {
    if (name in NOW) return scene(name);
    if (!running) play(true);
    if (name === 'song') { sim.nextSong(); say('A new song started. The card folds back into the foot line after six seconds.'); }
    if (name === 'call') { sim.ring(); say(sim.call ? 'Anna is calling. The call is picked up after a few seconds.' : 'Call ended.'); }
    if (name === 'warn') { sim.warn(); say(sim.message ? 'BMW shows its own message, the foot line makes room.' : 'Message gone.'); }
  }

  /* ---------- loop ---------- */
  let last = 0, phone = true;
  function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
    sim.sport = set.mode === 'sport';
    if (running) sim.step(dt);
    if (sim.phone !== phone) { phone = sim.phone; if (phone && set.scene === 'connect') say('CarPlay is connected and the map is there, with no route running.'); }
    map.app = set.app; map.look = set.look; map.free = !sim.guided;
    const n = sim.near || sim.next();
    map.follow(sim.s, sim.v, sim.guided ? n.d : 1e9, n.turn.big, running ? dt : 0, sim.snap);
    if (theme.mapAlpha !== 0 || sim.phone) map.render(Math.round(1632 * px), Math.round(656 * px));
    ctx.setTransform(px, 0, 0, px, 0, 0);
    theme.draw(ctx, model(dt), dt, map);
    mapEl.style.opacity = theme.mapAlpha;
    sim.snap = false;
    if (tick++ % 6 === 0) levers();
    requestAnimationFrame(frame);
  }

  function start(saved) {
    map = new window.PhoneMap(mapEl);
    sim = new window.Sim(map);
    if (saved && saved.set) { Object.assign(set, saved.set); }
    ['mode', 'app', 'look', 'units'].forEach((k) => { const r = document.querySelector('input[name=' + k + '][value=' + set[k] + ']'); if (r) r.checked = true; });
    $('zones').checked = set.zones;
    if (!(set.scene in NOW)) set.scene = 'cold';
    scene(set.scene, true);
    if (set.scene === 'cold') {               // open in the middle of it, with everything on screen
      Object.assign(sim, { s: 150, v: 13, pos: 'D', gear: 4, oil: 21, water: 31, boot: 99, since: 8, belt: 0, idle: 980 }); sim.rpm = sim.wheelRpm(); sim.near = sim.next();
    }
    if (!running) { play(false); say('Paused, because your device asks for less motion. Press Play to drive.'); }
    $('share').textContent = Math.round(theme.share(true) * 100);
    layout(); requestAnimationFrame(frame);
  }

  $('fns').addEventListener('click', (e) => { const b = e.target.closest('.fn'); if (b) act(b.dataset.do); });
  for (const k in LEV) $(k).addEventListener('input', (e) => { LEV[k].hold(Number(e.target.value)); if (!running) play(true); levers(); });
  $('free').addEventListener('click', () => { sim.held = { speed: null, rpm: null, oil: null }; levers(); });
  $('play').addEventListener('click', () => { play(!running); if (running) say(about(set.scene)); });
  document.querySelectorAll('.seg input').forEach((i) => i.addEventListener('change', () => {
    if (i.type === 'checkbox') set.zones = i.checked; else set[i.name] = i.value;
    if (i.name === 'units') say(about(set.scene));
    if (i.name === 'mode') say(set.scene === 'light' ? about('light') : i.value === 'sport' ? 'Sport. The theme stays the same. The car holds its gears longer, so the revs sit higher.' : 'Comfort. The car shifts early, so the revs stay low.');
    if (i.name === 'app') say(i.value === 'waze' ? 'Waze sends its map but no turns or arrival time, so the card is gone.' : 'Turns and arrival time come from the phone.');
    levers();
  }));
  function full(on) {
    stick.classList.toggle('on', on); layout();
    if (on && stick.requestFullscreen) stick.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    (on ? $('shut') : $('full')).focus();
  }
  $('full').addEventListener('click', () => full(true));
  $('shut').addEventListener('click', () => full(false));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && stick.classList.contains('on')) full(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && stick.classList.contains('on')) full(false); });
  new ResizeObserver(layout).observe(stage);
  addEventListener('resize', layout);

  window.PROTO = { get sim() { return sim; }, get map() { return map; }, theme, set, scene, act, play };
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ set }));
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
})();
