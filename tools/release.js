#!/usr/bin/env node
'use strict';
/* release.js - packs what the Store installs: the app's package, its icon and catalog.json.
 *
 *   node tools/release.js [--out FOLDER] [--base-url URL]        (without --out: release/out)
 *
 * These are the files of the GitHub release named "catalog", which the Store reads when this repository is added on
 * "Releases". The format is mgu-store's (docs/PUBLISHING.md there, "Catalog"). Nobody may pass on BMW's oap-sdk, so the
 * package leaves it out and the head unit adds its own. The same files give the same bytes. Needs Python 3. */
const cp = require('child_process'), crypto = require('crypto'), fs = require('fs'), path = require('path'), zlib = require('zlib');

const ROOT = path.join(__dirname, '..'), ID = 'meridian_cluster';
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

/* the files in a package: Map of name -> { data, owner, time } */
function unpack(tgz) {
  const t = zlib.gunzipSync(tgz), files = new Map();
  const text = (at, n) => { const s = t.toString('utf8', at, at + n), end = s.indexOf('\0'); return end < 0 ? s : s.slice(0, end); };
  for (let at = 0; at + 512 <= t.length && t[at];) {
    const size = parseInt(text(at + 124, 12), 8) || 0, type = String.fromCharCode(t[at + 156]), front = text(at + 345, 155);
    const name = (front ? front + '/' : '') + text(at, 100);
    if (type === '0') files.set(name, { data: t.subarray(at + 512, at + 512 + size), owner: text(at + 265, 32), time: parseInt(text(at + 136, 12), 8) });
    else if (type !== '5') throw new Error(name + ' is neither a file nor a folder');
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

/* builds the app and writes the three files into out; base goes in front of the package's name in the catalog */
function pack(out, base) {
  const folder = path.join(ROOT, 'apps', ID), spec = JSON.parse(fs.readFileSync(path.join(folder, 'app.json'), 'utf8')), name = ID + '@' + spec.version + '.tgz';
  if (!/^\d+\.\d+\.\d+$/.test(spec.version)) throw new Error('the version in app.json has to be x.y.z, it is ' + spec.version);
  const r = cp.spawnSync('python3', ['kit/tools/build.py', '--without-sdk', ID], { cwd: ROOT, encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONDONTWRITEBYTECODE: '1' }) });
  if (r.error || r.status !== 0) throw new Error('the build failed: ' + (r.error ? r.error.message : r.stdout + r.stderr));

  const data = fs.readFileSync(path.join(ROOT, 'dist', name)), icon = fs.readFileSync(path.join(folder, 'icon.png')), files = unpack(data);
  const inside = JSON.parse(files.get('package/package.json').data.toString('utf8')), foreign = Array.from(files.keys()).filter((f) => /(^|\/)(node_modules|oap-sdk)(\/|$)/.test(f));
  if (inside.name !== ID || inside.version !== spec.version) throw new Error('the package says it is ' + inside.name + '@' + inside.version + ', not ' + ID + '@' + spec.version);
  if (foreign.length) throw new Error('BMW’s oap-sdk must not be in a release: ' + foreign.join(', '));
  if (icon.readUInt32BE(16) !== 140 || icon.readUInt32BE(20) !== 140) throw new Error('the car’s Apps menu shows the icon pixel for pixel, so it has to be 140 x 140, not ' + icon.readUInt32BE(16) + ' x ' + icon.readUInt32BE(20));
  if (icon.length > 128 * 1024) throw new Error('the Store takes icons up to 128 KB, this one has ' + icon.length + ' bytes');

  const catalog = { schema: 2, components: [{
    id: ID, kind: 'app', title: spec.title, description: spec.description, version: spec.version, icon: ID + '.png', iconSha256: sha256(icon),
    artifact: { name, size: data.length, sha256: sha256(data), url: (base || '') + name },
    requires: spec.requires, uninstallable: true, mguHmi: spec.mguHmi,
  }] };
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, name), data);
  fs.writeFileSync(path.join(out, ID + '.png'), icon);
  fs.writeFileSync(path.join(out, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
  return catalog;
}

module.exports = { pack, unpack, sha256, ROOT, ID };

if (require.main === module) {
  const arg = (flag, or) => (process.argv.indexOf(flag) > 0 ? process.argv[process.argv.indexOf(flag) + 1] : or);
  try {
    const out = path.resolve(arg('--out', path.join(ROOT, 'release', 'out'))), a = pack(out, arg('--base-url', '')).components[0].artifact;
    console.log(a.name + '  ' + a.size + ' bytes  ' + a.sha256.slice(0, 12) + '\nin ' + (path.relative(process.cwd(), out) || '.'));
  } catch (e) { console.error('release: ' + e.message); process.exitCode = 1; }
}
