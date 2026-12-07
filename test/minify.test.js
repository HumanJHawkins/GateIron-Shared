'use strict';
// npm test. gateiron-minify (minify.js): a copy or the folder itself minified, what it leaves alone, a script's
// globals kept, and this package's own assets still working minified.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { minifyDir } = require('../minify.js');

const BIN = path.join(__dirname, '..', 'minify.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gi-minify-'));
const FILES = {
  'js/page.js': 'function pageGreeting(name) {\n  // a comment\n  const greeting = "Hello, " + name;\n  return greeting;\n}\n',
  'js/mod.mjs': 'import { x } from "/js/other.js";\nexport const doubled = x * 2; // a comment\n',
  'css/site.css': '/* a comment */\n.a {\n  color: red;\n  margin: 0px 0px 0px 0px;\n}\n',
  'vendor/lib.js': 'function   kept ( ) { return 1 }\n',
  'js/lib.min.js': 'function   kept ( ) { return 1 }\n',
  'js/server.js': 'function   kept ( ) { return 1 }\n',
  'index.html': '<!doctype html>\n<p>  kept  </p>\n',
};
function site() {
  const dir = tmp();
  for (const [f, text] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  return dir;
}
const read = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8');

test('a copy is minified and its source left alone; vendor, *.min and --skip files are copied as they are', () => {
  const src = site();
  const copy = path.join(tmp(), 'out');
  const r = spawnSync(process.execPath, [BIN, `${src}=${copy}`, '--skip', 'js/server.js'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /3 files/);
  for (const f of Object.keys(FILES)) assert.equal(read(src, f), FILES[f]);
  for (const f of ['vendor/lib.js', 'js/lib.min.js', 'js/server.js', 'index.html']) assert.equal(read(copy, f), FILES[f]);
  for (const f of ['js/page.js', 'js/mod.mjs', 'css/site.css']) assert.ok(read(copy, f).length < FILES[f].length, f);
  assert.doesNotMatch(read(copy, 'js/page.js'), /comment/);
  assert.match(read(copy, 'js/mod.mjs'), /from"\/js\/other\.js"/);
  assert.match(read(copy, 'js/mod.mjs'), /export\{\w+ as doubled\}|export const doubled/);
  const ctx = {};
  vm.runInNewContext(read(copy, 'js/page.js'), ctx);
  assert.equal(ctx.pageGreeting('Ann'), 'Hello, Ann');
});

test('a folder named alone is minified in place, and a file that will not parse names itself', () => {
  const dir = site();
  assert.equal(minifyDir(dir).files, 4);
  assert.ok(read(dir, 'js/server.js').length < FILES['js/server.js'].length);
  fs.writeFileSync(path.join(dir, 'js/broken.js'), 'function (');
  assert.throws(() => minifyDir(dir), /broken\.js/);
});

test("this package's assets work minified: returnTo answers as before, and the editor's tests pass", (t) => {
  const copy = path.join(tmp(), 'assets');
  const r = minifyDir(path.join(__dirname, '..', 'assets'), { copy });
  assert.ok(r.files > 10 && r.after < r.before * 0.8, JSON.stringify(r));
  const { safeReturnTo } = require('../assets/returnTo.js');
  const win = { URL };
  win.self = win;
  vm.runInNewContext(read(copy, 'returnTo.js'), win);
  for (const v of ['/ok?a=1', '//evil.example', '/\\evil.example', 'https://evil.example/', '/shop']) {
    assert.equal(win.GateIronReturnTo.safeReturnTo(v), safeReturnTo(v), v);
  }
  // Its own run, not a subtest of this one: NODE_TEST_CONTEXT would make it report to this runner instead.
  const env = { ...process.env, GATEIRON_ASSETS: copy };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(__dirname, 'editor.browser.test.js')], { encoding: 'utf8', env });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /^# fail 0$/m);
  if (!/^# pass [1-9]/m.test(run.stdout)) t.diagnostic('the editor tests skipped: no Firefox');
});
