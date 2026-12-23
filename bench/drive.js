'use strict';
/* drive.js - a long drive on a bench of its own (port 8077): songs, calls, messages, phone on and off, mode changes. Every
 * half minute it says what the app and the drawing service carry; at the end whether anything grew or went wrong.
 *
 *   node bench/drive.js 20          minutes */
const http = require('http');
const path = require('path');
const { fork } = require('child_process');
const eyes = require('./eyes');
const PORT = 8077, minutes = Number(process.argv[2]) || 10, wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const call = (method, p, o) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method }, (res) => { const b = []; res.on('data', (d) => b.push(d)); res.on('end', () => { const s = Buffer.concat(b).toString(); ok(s ? JSON.parse(s) : null); }); }); r.on('error', no); if (o) r.write(JSON.stringify(o)); r.end(); });

(async () => {
  const server = fork(path.join(__dirname, 'server.js'), [], { env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  for (let i = 0; i < 150; i++) { try { if ((await call('GET', '/scene')).app === 'running') break; } catch (e) { /* not up yet */ } await wait(200); }
  const acts = [() => ({ event: 'song' }), () => ({ event: 'call' }), () => ({ event: 'warn' }), () => ({ event: 'pause' }), () => ({ scene: 'highway' }), () => ({ scene: 'cold' }), () => ({ scene: 'connect' }), () => ({ scene: 'city' }), () => ({ scene: 'hot' }), () => ({ set: { mode: 'SPORT_DYNAMIC' } }), () => ({ set: { mode: 'COMFORT' } }), () => ({ set: { app: 'waze' } }), () => ({ set: { app: 'apple' } })];
  const end = Date.now() + minutes * 60000, seen = { cut: {}, gone: 0, most: 0, bytes: 0 }; let next = Date.now() + 4000, tell = Date.now() + 30000, k = 0;
  console.log('min   MB heap  cpu%  messages/s  KB/s  layers  animations  refused');
  while (Date.now() < end) {
    await wait(250); const r = await call('GET', '/scene'), s = eyes(r.scene, r.now); if (s.cut) s.cut.forEach((c) => { seen.cut[c.split(' ')[0]] = c; }); if (!s.theme) seen.gone++;
    seen.most = Math.max(seen.most, r.stats.messages || 0); seen.bytes = Math.max(seen.bytes, r.stats.bytes || 0);
    if (Date.now() > next) { next = Date.now() + 5000 + (k * 7919 % 9) * 1000; await call('POST', '/car', acts[k++ * 5 % acts.length]()); }
    if (Date.now() > tell) { tell += 30000; const L = r.load || {}; console.log(((minutes * 60000 - (end - Date.now())) / 60000).toFixed(1).padEnd(5), String(L.mb).padEnd(3), String(L.heap).padEnd(5), String(L.cpu).padEnd(5), String(r.stats.messages).padEnd(11), ((r.stats.bytes || 0) / 1024).toFixed(1).padEnd(5), String(s.layers).padEnd(7), String(s.moves).padEnd(11), r.refused); }
  }
  const log = (await call('GET', '/log?n=800')).filter((l) => l.l === 'error' || l.l === 'warn'), r = await call('GET', '/scene');
  console.log('most in one second: ' + seen.most + ' messages, ' + (seen.bytes / 1024).toFixed(1) + ' KB; not on the cluster ' + (seen.gone / 4).toFixed(1) + ' s; refused ' + r.refused + '; app ' + r.app + '; warnings ' + log.length + (log.length ? ': ' + log.slice(0, 5).map((l) => l.s.slice(0, 200)).join(' | ') : ''));
  console.log('lines wider than their place: ' + (Object.keys(seen.cut).map((c) => seen.cut[c]).join(' | ') || 'none'));
  server.kill('SIGTERM'); setTimeout(() => process.exit(0), 1500);
})();
