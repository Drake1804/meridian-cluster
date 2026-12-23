#!/usr/bin/env node
'use strict';
/* test-install.js - installs Meridian on a pretend head unit with the Store's own installer, and takes it off again.
 *
 *   node tools/test-install.js                 packs the app as a release does and installs that
 *   node tools/test-install.js FILE.tgz        installs this package, a published one for example
 *
 * A car refuses the whole app when it asks for one name the car does not have, and a package from a release cannot leave
 * anything out. So the pretend head unit has the names in car-services.json, all of them seen in cars, and what the kit
 * asks for in every app made with it. The installer and the pretend head unit are mgu-store's, always the same version,
 * fetched from GitHub. APP_NODE=<node 8.16.2> in front runs the installer on the car's version. */
const cp = require('child_process'), fs = require('fs'), Module = require('module'), os = require('os'), path = require('path');
const { pack, unpack, ROOT, ID } = require('./release'), cars = require('./car-services.json');

const STORE = 'https://github.com/robertnisipeanu/mgu-store.git', COMMIT = '5b367ff8b33caca82a00715eb9af537aa19e228d';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'meridian-install-'));

let done = 0;
function ok(is, what, but) { if (!is) throw new Error('FAIL ' + what + (but === undefined ? '' : '\n     ' + String(but).trim().split('\n').join('\n     '))); done++; console.log('ok   ' + what); }

function fetchStore() {
  const at = path.join(TMP, 'store'); fs.mkdirSync(at);
  [['init', '-q'], ['fetch', '-q', '--depth', '1', STORE, COMMIT], ['checkout', '-q', COMMIT, '--', 'deploy', 'tools']].forEach((a) => {
    const r = cp.spawnSync('git', a, { cwd: at, encoding: 'utf8' }); if (r.error || r.status !== 0) throw new Error('the Store’s installer could not be fetched: ' + (r.error ? r.error.message : r.stderr));
  });
  // the installer copies one library to the car, which is not in the repository: here a file with its name will do
  const guard = path.join(at, 'deploy', 'wipe-guard', 'build', 'target'); fs.mkdirSync(guard, { recursive: true }); fs.writeFileSync(path.join(guard, 'libmgu-wipe-guard.so'), 'not the real one\n');
  return at;
}

/* A Mac has no /proc/self/fd, through which the installer walks its folders, and its stat has other options */
function likeLinux() {
  const bin = path.join(TMP, 'bin'), js = path.join(TMP, 'proc-fd.js'); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'stat'), '#!/bin/sh\necho 5000000 4096 1000000\n', { mode: 0o755 });
  fs.writeFileSync(js, `'use strict';
const fs = require('fs'), dirs = {}, SELF = /^\\/proc\\/self\\/fd\\/(\\d+)/;
const real = (p) => { if (typeof p !== 'string' && !Buffer.isBuffer(p)) return p; const s = Buffer.from(p).toString('latin1'), m = SELF.exec(s.slice(0, 40)); return m && dirs[m[1]] ? Buffer.from(dirs[m[1]] + s.slice(m[0].length), 'latin1') : p; };
Object.keys(fs).filter((k) => /Sync$/.test(k) && typeof fs[k] === 'function').forEach((k) => { const was = fs[k]; fs[k] = function (a, b) { const args = Array.from(arguments); args[0] = real(a); if (args.length > 1) args[1] = real(b); return was.apply(fs, args); }; });
const open = fs.openSync; fs.openSync = function (p) { const fd = open.apply(fs, arguments); if (typeof p === 'string' || Buffer.isBuffer(p)) dirs[fd] = Buffer.from(real(p)).toString('latin1'); return fd; };
`);
  process.env.PATH = bin + path.delimiter + process.env.PATH; process.env.NODE_OPTIONS = '--require ' + js;
}

/* mgu-store's own tests, up to where they would start: they hold its pretend head unit */
function pretend(at) {
  const file = path.join(at, 'deploy', 'test', 'run.js'), code = fs.readFileSync(file, 'utf8'), end = code.indexOf('\nif (process.getuid() !== 0) {');
  if (end < 0) throw new Error('mgu-store’s tests are not as this expects them');
  if (process.env.APP_NODE) process.env.MGU_TEST_UNIT_NODE = process.env.APP_NODE;
  if (process.platform === 'darwin') likeLinux();
  const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(code.slice(0, end) + '\nmodule.exports = { donorRoot, T };', file);
  return m.exports;
}

/* the list a head unit keeps of its services, in its own form (/etc/oap/someip/someip-interfaces.json) */
const LIST = 'etc/oap/someip/someip-interfaces.json', CERT = 'de.bmw.infotainment.certification.Certification';      // the installer adds this one to every app
function services(manifest) {
  const L = { version: 1, interfaces: {}, instanceIDs: {} }, some = (x) => (x === undefined || x === '*' ? [] : [].concat(x)); let id = 0;
  const ids = (names, key) => names.reduce((o, n) => Object.assign(o, { [n]: key ? { [key]: ++id } : ++id }), {});
  const add = (name, o) => {
    const fields = {}; Object.keys(o.fields).forEach((f) => { fields[f] = {}; [['r', 'getter'], ['s', 'notifier']].forEach((a) => { if (o.fields[f].indexOf(a[0]) >= 0) fields[f][a[1]] = { id: ++id }; }); });
    L.interfaces[name] = { serviceId: ++id, fields, methods: ids(some(o.methods), 'methodId'), events: ids(some(o.broadcasts), 'eventId') };
    L.instanceIDs[name] = ids(o.instances);
  };
  const all = Object.assign({ [CERT]: '*' }, manifest.services, manifest.proxies);
  Object.keys(all).forEach((name) => {
    const c = cars[name], k = all[name];
    if (c) add(name, { instances: c._instances, methods: c._methods, broadcasts: c._broadcasts, fields: Object.keys(c).filter((f) => f[0] !== '_').reduce((o, f) => Object.assign(o, { [f]: c[f] }), {}) });
    else add(name, { instances: some(k.instances).filter((n) => n.indexOf('$') < 0).concat('13001'), methods: k.methods, broadcasts: k.broadcasts, fields: k.attributes || {} });      // the kit's: taken to be there
  });
  return L;
}

function test(file, Unit) {
  const inside = unpack(fs.readFileSync(file)), read = (n) => JSON.parse(inside.get('package/' + n).data.toString('utf8')), version = read('package.json').version;
  const signals = Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', ID, 'app.json'), 'utf8')).signals), unseen = signals.filter((s) => !cars[s]);
  ok(!unseen.length, 'every service in app.json was seen in a car', unseen.join(', ') + '\nadd it to tools/car-services.json, with the car it was seen in');

  const full = services(read('manifest.json')), short = (name) => signals.find((s) => s.endsWith('.' + name));
  const unit = (change) => { const L = JSON.parse(JSON.stringify(full)), root = Unit.donorRoot(); if (change) change(L.interfaces, L.instanceIDs); fs.mkdirSync(path.dirname(root.p(LIST)), { recursive: true }); fs.writeFileSync(root.p(LIST), JSON.stringify(L)); return root; };
  const install = (root) => root.run(['install', '--artifact', file, '--yes']), there = (root) => root.status().components.some((c) => c.id === ID && c.version === version);

  let root = unit(), r = install(root);
  ok(r.status === 0 && there(root), 'the Store installs ' + ID + ' ' + version + ' on a car with these services', r.out);
  ok(!/not on this unit/.test(r.out), 'and leaves nothing out', r.out);
  r = root.run(['uninstall', ID, '--yes']); ok(r.status === 0 && !there(root), 'and takes it off again', r.out);

  root = unit((I) => signals.forEach((s) => { delete I[s]; })); r = install(root);
  ok(r.status === 0 && there(root) && /not on this unit/.test(r.out), 'a car without any of them: the Store leaves them out and installs the rest', r.out);

  // that these checks can fail: one name less, and the Store refuses all of it
  [['an instance', 'instance "Main_Instance"', (I, N) => { N[short('Guidance')] = { Another: 1 }; }],
    ['a value', 'field "statusCarSpeed2"', (I) => { delete I[short('Vehicle2')].fields.statusCarSpeed2; }],
    ['a way to read a value', 'field "name" cannot be read', (I) => { delete I[short('VoiceCall')].fields.name.getter; }],
    ['a method', 'method "queryContent"', (I) => { I[short('GuidanceEventList')].methods = {}; }]].forEach(([what, why, change]) => {
    root = unit(change); const before = root.hash().hash; r = install(root);
    ok(r.status === 2 && r.out.indexOf(why) >= 0 && root.hash().hash === before, 'a car without ' + what + ' it asks for: refused, and nothing changed', r.out);
  });
}

let Unit = null;
try {
  const file = process.argv[2] ? path.resolve(process.argv[2]) : path.join(TMP, pack(TMP).components[0].artifact.name);
  test(file, Unit = pretend(fetchStore())); console.log(done + ' checks, 0 failed');
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally { [TMP, Unit && Unit.T].filter(Boolean).forEach((d) => fs.rmSync(d, { recursive: true, force: true })); }
