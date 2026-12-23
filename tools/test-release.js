#!/usr/bin/env node
'use strict';
/* test-release.js - checks release.js and publish.js without touching GitHub: a stand-in for gh keeps a release in a
 * folder and refuses, as the real one does, to upload over a file without --clobber.
 *
 *   node tools/test-release.js */
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { pack, unpack, sha256, ROOT, ID } = require('./release'), { conflict, older } = require('./publish');

let done = 0;
function ok(is, what, but) { if (!is) throw new Error('FAIL ' + what + (but === undefined ? '' : '\n     ' + (typeof but === 'string' ? but : JSON.stringify(but)))); done++; console.log('ok   ' + what); }
const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', ID, 'app.json'), 'utf8')), NAME = ID + '@' + spec.version + '.tgz', REPO = 'test/not-a-real-one';
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

const GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), crypto = require('crypto'), a = process.argv.slice(2), E = process.env, dir = E.FAKE_RELEASE, what = a.slice(0, 2).join(' ');
fs.appendFileSync(E.FAKE_LOG, JSON.stringify(a) + '\\n');
const no = (s) => { console.error(s); process.exit(1); };
if (a[0] === 'api' && a[1] === '-X' && E.FAKE_NO_TAG) no('HTTP 403');
if (a[0] === 'api') { if (/commits/.test(a[1]) && E.FAKE_NOT_PUSHED) no('HTTP 422'); process.exit(0); }
if (a[2] !== 'catalog' || a[a.indexOf('--repo') + 1] !== '${REPO}') no('not the stand-in release');
if (what === 'release create') { fs.mkdirSync(dir); process.exit(0); }
if (!fs.existsSync(dir)) no('release not found');
if (what === 'release view') console.log(JSON.stringify({ assets: fs.readdirSync(dir).map((name) => ({ name, digest: E.FAKE_NO_DIGEST === name ? null : 'sha256:' + crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex') })) }));
else if (what === 'release download') process.stdout.write(fs.readFileSync(path.join(dir, a[a.indexOf('--pattern') + 1])));
else if (what === 'release upload') { const name = path.basename(a[3]), to = path.join(dir, name); if (fs.existsSync(to) && a.indexOf('--clobber') < 0) no('there is a file of this name'); if (E.FAKE_BREAK === name) fs.writeFileSync(to, 'something else'); else fs.copyFileSync(a[3], to); }
else if (what !== 'release edit') no('the stand-in does not know ' + a.join(' '));
`;

function rig(root) {
  const bin = path.join(root, 'bin'); let n = 0; fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'gh'), GH, { mode: 0o755 });
  return (release, more, env) => {
    const log = path.join(root, 'log' + (++n)); fs.writeFileSync(log, '');
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'publish.js'), '--repo', REPO, '--work', path.join(root, 'work' + n), '--allow-dirty'].concat(more || []), { encoding: 'utf8', env: Object.assign({}, process.env, { PATH: bin + path.delimiter + process.env.PATH, GH_TOKEN: '', GITHUB_TOKEN: '', FAKE_RELEASE: release, FAKE_LOG: log }, env) });
    const calls = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    return { good: r.status === 0, said: r.stdout + r.stderr, up: calls.filter((c) => c[1] === 'upload').map((c) => path.basename(c[3]) + (c.indexOf('--clobber') > 0 ? ' over' : '')).join(', '), calls: calls.map((c) => c.slice(0, 2).join(' ')) };
  };
}
const list = (dir) => fs.readdirSync(dir).sort().map((f) => f + ' ' + sha256(fs.readFileSync(path.join(dir, f)))).join('\n');

function testPack(root) {
  const one = path.join(root, 'one'), two = path.join(root, 'two'), c = pack(one, 'https://x/').components[0]; pack(two, 'https://x/');
  ok(list(one) === list(two), 'the same files give the same bytes');
  const data = fs.readFileSync(path.join(one, NAME)), files = unpack(data), p = JSON.parse(files.get('package/package.json').data.toString('utf8')), names = Array.from(files.keys());
  ok(c.artifact.name === NAME && c.artifact.size === data.length && c.artifact.sha256 === sha256(data) && c.artifact.url === 'https://x/' + NAME, 'the catalog describes the package as it is', c.artifact);
  ok(c.iconSha256 === sha256(fs.readFileSync(path.join(one, c.icon))), 'and the icon');
  ok(c.id === ID && c.version === spec.version && c.requires['cluster-render'] && c.requires['waze-on-cluster'] && c.mguHmi.join() === 'ID7', 'it asks for the renderer and Maps on cluster, for iDrive 7', c);
  ok(p.name === ID && p.version === spec.version && p.main === 'javascript/app.js' && p.mguAppStartType === 'autostart', 'the package starts with the car', p);
  ok(!names.some((f) => /node_modules|oap-sdk/.test(f)), 'nothing of BMW’s oap-sdk is inside');
  ['javascript/app.js', 'javascript/art.pack', 'javascript/NOTICE', 'javascript/kit/mgu.js', 'cluster-map-layouts.json', 'manifest.json', 'permissions.json', 'rhmiData/application.json'].forEach((f) => ok(files.has('package/' + f), 'inside: ' + f));
  ok(Array.from(files.values()).every((f) => f.owner === '' && f.time === 499162500), 'no owner’s name and no clock time inside');
  return one;
}

function testConflict() {
  const mine = { id: 'a', version: '1.10.0', artifact: { name: 'a@1.10.0.tgz', sha256: 'aa' } }, pub = (version, sha) => ({ components: [{ id: 'a', version, artifact: { name: 'a@' + version + '.tgz', sha256: sha } }] }), none = new Map();
  ok(older('1.9.0', '1.10.0') && !older('1.10.0', '1.9.0') && !older('1.9.0', '1.9.0') && !older('2.0.0', '1.9.9'), 'versions are compared as numbers');
  ok(!conflict(mine, { components: [] }, none) && !conflict(mine, pub('1.9.0', 'x'), new Map([['a@1.9.0.tgz', 'x']])), 'a new version may go up');
  ok(!conflict(mine, pub('1.10.0', 'aa'), new Map([['a@1.10.0.tgz', 'aa']])), 'the same version with the same contents is fine');
  ok(/other contents/.test(conflict(mine, pub('1.10.0', 'bb'), none)) && /other contents/.test(conflict(mine, { components: [] }, new Map([['a@1.10.0.tgz', 'bb']]))), 'the same version with other contents is stopped');
  ok(/other contents/.test(conflict(mine, { components: [] }, new Map([['a@1.10.0.tgz', null]]))), 'so is one whose contents GitHub does not tell');
  ok(/only goes up/.test(conflict(mine, pub('1.11.0', 'x'), none)), 'a version below the published one is stopped');
}

function testPublish(root, built) {
  const go = rig(root), rel = path.join(root, 'release'), copy = (name) => { const to = path.join(root, name); fs.mkdirSync(to); fs.readdirSync(rel).forEach((f) => fs.copyFileSync(path.join(rel, f), path.join(to, f))); return to; };
  let r = go(rel, ['--dry-run']); ok(r.good && !fs.existsSync(rel) && !r.up && /would: make the release/.test(r.said), 'dry run: says what it would do and does nothing', r.said);
  r = go(rel, [], { FAKE_NOT_PUSHED: '1' }); ok(!r.good && !fs.existsSync(rel) && /push it first/.test(r.said), 'a commit that is not on GitHub: stopped', r.said);
  r = go(rel); ok(r.good && r.up === [NAME, ID + '.png', 'catalog.json'].join(', '), 'the first release: package, icon, and the catalog last', r.up + r.said);
  const c = json(path.join(rel, 'catalog.json')).components[0]; ok(c.artifact.url === 'https://github.com/' + REPO + '/releases/download/catalog/' + NAME && c.artifact.sha256 === sha256(fs.readFileSync(path.join(rel, NAME))), 'the catalog leads to the package on the release', c.artifact);
  ok(sha256(fs.readFileSync(path.join(rel, NAME))) === sha256(fs.readFileSync(path.join(built, NAME))), 'which is the one release.js packs');
  const before = list(rel); r = go(rel); ok(r.good && !r.up && list(rel) === before && /same contents/.test(r.said), 'the same again: nothing is uploaded', r.up + r.said);

  const old = copy('old'), cat = json(path.join(old, 'catalog.json')); cat.components[0].version = '0.0.9'; cat.components[0].artifact.name = ID + '@0.0.9.tgz'; fs.renameSync(path.join(old, NAME), path.join(old, ID + '@0.0.9.tgz')); fs.writeFileSync(path.join(old, 'catalog.json'), JSON.stringify(cat));
  r = go(old); ok(r.good && r.up === NAME + ', catalog.json over' && fs.existsSync(path.join(old, ID + '@0.0.9.tgz')), 'a new version: package, then the catalog; the older package stays', r.up + r.said);
  ok(r.calls.slice(-2).join() === 'release edit,api -X', 'then the text and the tag of the release', r.calls);

  r = go(rel, [], { FAKE_NO_TAG: '1' }); ok(r.good && /tag stays where it was \(HTTP 403\)/.test(r.said), 'a tag GitHub does not move: said, and no failure', r.said);

  const other = copy('other'); fs.writeFileSync(path.join(other, NAME), 'a package with other contents'); r = go(other); ok(!r.good && !r.up && /Raise "version"/.test(r.said), 'other contents under a published number: stopped, nothing uploaded', r.said);
  r = go(copy('mute'), [], { FAKE_NO_DIGEST: NAME }); ok(!r.good && !r.up, 'contents GitHub does not tell: stopped, nothing uploaded', r.said);
  const broken = path.join(root, 'broken'); r = go(broken, [], { FAKE_BREAK: NAME }); ok(!r.good && r.up === NAME && !fs.existsSync(path.join(broken, 'catalog.json')), 'a package that arrives broken: no catalog', r.up + r.said);

  const git = path.join(root, 'git'); fs.mkdirSync(git); fs.writeFileSync(path.join(git, 'git'), '#!/bin/sh\n[ "$1" = status ] && echo " M apps/x.js"\nexit 0\n', { mode: 0o755 });
  const d = cp.spawnSync(process.execPath, [path.join(__dirname, 'publish.js'), '--repo', REPO, '--work', path.join(root, 'workd')], { encoding: 'utf8', env: Object.assign({}, process.env, { PATH: git + path.delimiter + path.join(root, 'bin') + path.delimiter + process.env.PATH, FAKE_LOG: path.join(root, 'logd'), FAKE_RELEASE: rel }) });
  ok(d.status === 1 && /not committed/.test(d.stderr) && !fs.existsSync(path.join(root, 'logd')), 'files that are not committed: stopped before GitHub is asked anything', d.stderr);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'meridian-release-'));
try { testConflict(); testPublish(root, testPack(root)); console.log(done + ' checks, 0 failed'); }
catch (e) { console.error(e.message); process.exitCode = 1; }
finally { fs.rmSync(root, { recursive: true, force: true }); }
