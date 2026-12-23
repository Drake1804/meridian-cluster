#!/usr/bin/env node
'use strict';
/* publish.js - puts this commit on the GitHub release named "catalog", which the Store in the car reads.
 *
 *   node tools/publish.js [--dry-run] [--repo OWNER/NAME] [--work FOLDER] [--allow-dirty]
 *
 * The Release workflow runs it after the tests. The package goes up first and catalog.json after it, so the catalog never
 * names a package that is not there yet. Older packages stay on the release.
 *
 * A published version never changes, because a car may have it already. When this build differs from what is published
 * under its number, the run stops before it uploads anything, and the version in app.json has to go up.
 *
 * --dry-run builds, compares and says what it would do. --allow-dirty takes files that are not committed; a real release
 * must not. Needs git, Python 3 and gh, signed in. */
const cp = require('child_process'), fs = require('fs'), path = require('path');
const { pack, sha256, ROOT, ID } = require('./release');

const TAG = 'catalog', NOTES = path.join(ROOT, 'docs', 'RELEASE.md');

function ask(cmd, args) {
  const r = cp.spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.error) throw new Error(cmd + ': ' + r.error.message);
  return r;
}
function run(cmd, args) {
  const r = ask(cmd, args);
  if (r.status !== 0) throw new Error(cmd + ' ' + args.slice(0, 3).join(' ') + ' failed: ' + (r.stderr || r.stdout).trim());
  return r.stdout.trim();
}
const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] < y[i]; };

/* why this package must not go up, or '' */
function conflict(mine, published, files) {
  const a = mine.artifact, listed = published.components.filter((c) => c.id === mine.id)[0], file = files.get(a.name);
  if (listed && older(mine.version, listed.version)) return listed.version + ' is published already, and this is ' + mine.version + '. The Store only goes up.';
  const other = listed && listed.artifact.name === a.name && listed.artifact.sha256 !== a.sha256 ? listed.artifact.sha256 : file !== undefined && file !== a.sha256 ? file || 'unknown' : '';
  return other && mine.version + ' is published already with other contents (' + other.slice(0, 12) + ', this build ' + a.sha256.slice(0, 12) + '). Raise "version" in apps/' + ID + '/app.json, commit it, and run this again.';
}

function publish(o) {
  const say = (s) => console.log((o.dry ? 'would: ' : '') + s), files = () => new Map(JSON.parse(run('gh', ['release', 'view', TAG, '--repo', o.repo, '--json', 'assets'])).assets.map((a) => [a.name, a.digest ? a.digest.replace(/^sha256:/, '') : null]));
  const open = run('git', ['status', '--porcelain']);
  if (open && !o.dirty) throw new Error('some files are not committed, so the release would not match its source:\n' + open);
  const commit = run('git', ['rev-parse', 'HEAD']);

  fs.rmSync(o.work, { recursive: true, force: true });
  const catalog = pack(o.work, 'https://github.com/' + o.repo + '/releases/download/' + TAG + '/'), mine = catalog.components[0], a = mine.artifact;
  const seen = ask('gh', ['release', 'view', TAG, '--repo', o.repo, '--json', 'assets']), first = seen.status !== 0;
  if (first && !/release not found/i.test(seen.stderr)) throw new Error('cannot read the release: ' + seen.stderr.trim());
  const there = first ? new Map() : files(), published = there.has('catalog.json') ? JSON.parse(run('gh', ['release', 'download', TAG, '--repo', o.repo, '--pattern', 'catalog.json', '--output', '-'])) : { components: [] };
  const why = conflict(mine, published, there);
  if (why) throw new Error(why + ' Nothing was uploaded.');
  if (!o.dry && ask('gh', ['api', 'repos/' + o.repo + '/commits/' + commit, '--silent']).status !== 0) throw new Error('commit ' + commit.slice(0, 7) + ' is not on GitHub yet: push it first. Nothing was uploaded.');

  const upload = (name, over) => { say('upload ' + name); if (!o.dry) run('gh', ['release', 'upload', TAG, path.join(o.work, name), '--repo', o.repo].concat(over ? '--clobber' : [])); };
  const notes = path.join(o.work, 'notes.md'), title = mine.title + ' ' + mine.version + ' for iDrive 7';
  fs.writeFileSync(notes, fs.readFileSync(NOTES, 'utf8').trim() + '\n\n' + mine.version + ' was built from commit ' + commit + '.\n');
  if (first) { say('make the release "' + TAG + '"'); if (!o.dry) run('gh', ['release', 'create', TAG, '--repo', o.repo, '--target', commit, '--title', title, '--notes-file', notes]); }

  if (there.has(a.name)) console.log(a.name + ' is there already, with the same contents'); else upload(a.name);
  if (!o.dry) { const now = files().get(a.name); if (now !== null && now !== a.sha256) throw new Error(a.name + ' did not arrive as it was built, so the catalog stays as it was'); }
  [mine.icon, 'catalog.json'].forEach((name) => { if (there.get(name) !== sha256(fs.readFileSync(path.join(o.work, name)))) upload(name, there.has(name)); });

  /* the page of the release: its text, and the tag on the commit the package was built from */
  if (!first) {
    say('update the text and the tag of the release');
    if (!o.dry) {
      run('gh', ['release', 'edit', TAG, '--repo', o.repo, '--title', title, '--notes-file', notes]);
      const tag = ask('gh', ['api', '-X', 'PATCH', 'repos/' + o.repo + '/git/refs/tags/' + TAG, '-f', 'sha=' + commit, '-F', 'force=true', '--silent']);
      if (tag.status !== 0) console.log('the tag stays where it was (' + tag.stderr.trim() + '). The car does not need it, and the text names the commit.');
    }
  }
  console.log(o.dry ? 'dry run: nothing was uploaded' : mine.title + ' ' + mine.version + ' is on https://github.com/' + o.repo + '/releases/tag/' + TAG);
}

module.exports = { conflict, older };

if (require.main === module) {
  const v = process.argv, has = (f) => v.indexOf(f) > 0, arg = (f, or) => (has(f) ? v[v.indexOf(f) + 1] : or);
  try { publish({ dry: has('--dry-run'), dirty: has('--allow-dirty'), repo: arg('--repo', process.env.GITHUB_REPOSITORY || 'Drake1804/meridian-cluster'), work: path.resolve(arg('--work', path.join(ROOT, 'release', 'work'))) }); }
  catch (e) { console.error('publish: ' + e.message); process.exitCode = 1; }
}
