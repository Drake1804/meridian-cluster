'use strict';
/* check-es2017.js - reads the app and the kit as the car's Node 8 does: strictly as ES2017, regular expressions included.
 * check-node8.js next to it looks for calls that Node 8 lacks. Needs nothing but Node itself.
 *
 *   node tools/check-es2017.js [file or folder ...]     (default: apps/* and kit/runtime) */
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
if (process.execArgv.indexOf('--expose-internals') < 0) {
  process.exit(spawnSync(process.execPath, ['--expose-internals', '--no-warnings', __filename].concat(process.argv.slice(2)), { stdio: 'inherit' }).status);
}
const acorn = require('internal/deps/acorn/acorn/dist/acorn'), ROOT = path.join(__dirname, '..');
const APPS = path.join(ROOT, 'apps'), given = process.argv.slice(2).map((p) => path.resolve(p));
const from = given.length ? given : fs.readdirSync(APPS).map((d) => path.join(APPS, d)).concat(path.join(ROOT, 'kit', 'runtime'));
const files = [].concat(...from.filter((p) => fs.existsSync(p)).map((p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).filter((f) => /\.js$/.test(f)).map((f) => path.join(p, f)) : [p])));
let bad = 0;
files.forEach((f) => {
  const src = fs.readFileSync(f, 'utf8').replace(/^#!.*/, '');
  try { acorn.parse('(function (exports, require, module, __filename, __dirname) {' + src + '\n})', { ecmaVersion: 2017 }); }
  catch (e) { bad++; console.log(path.relative(ROOT, f) + '  ' + e.message); }
});
console.log(bad ? bad + ' of ' + files.length + ' files are too new for Node 8' : 'check-es2017: OK (' + files.length + ' files)');
process.exit(bad ? 1 : 0);
