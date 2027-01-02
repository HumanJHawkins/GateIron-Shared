'use strict';
// confirm.js in headless Firefox: the dialog names the thing with its action as the button, opens on Cancel, keeps Tab
// inside, answers false for Cancel, Escape and a click outside and true for the action, puts the focus back on the
// button that opened it, and goes from the page. Skipped without Firefox.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { firefox } = require('../testBrowser');

const ASSET = (f) => fs.readFileSync(path.join(__dirname, '..', 'assets', f));
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>c</title>
<link rel="stylesheet" href="/chrome.css"><link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/confirm.css"><script src="/confirm.js" defer></script><script src="/page.js" defer></script></head>
<body><main id="main"><button type="button" id="before">Before</button> <button type="button" id="remove">Remove Pat</button> <button type="button" id="after">After</button></main></body></html>`;
// The page's Remove asks; window.said holds each answer.
const PAGE_JS = `window.said = [];
window.opts = { title: 'Remove Pat from Mosier Schools?', action: 'Remove' };
document.getElementById('remove').addEventListener('click', function () { GateIronConfirm(window.opts).then(function (yes) { window.said.push(yes); }); });`;

const server = http.createServer((req, res) => {
  const files = { '/chrome.css': ['text/css', 'chrome.css'], '/confirm.css': ['text/css', 'confirm.css'], '/confirm.js': ['text/javascript', 'confirm.js'] };
  if (files[req.url]) { res.writeHead(200, { 'content-type': files[req.url][0] }); res.end(ASSET(files[req.url][1])); return; }
  // A site's universal reset, which takes the browser's centering margin off every element.
  if (req.url === '/site.css') { res.writeHead(200, { 'content-type': 'text/css' }); res.end('* { margin: 0; }'); return; }
  if (req.url === '/page.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(PAGE_JS); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(PAGE);
});

let ff;
let base;
test.before(async () => {
  ff = await firefox();
  if (!ff) { return; }
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (ff) { await ff.close(); } server.close(); });
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const TAB = ''; const SHIFT = ''; const ESCAPE = ''; const ENTER = '';

// A tab on the page with the dialog opened from Remove by the keyboard, so the focus starts there as a person's would.
async function opened(opts) {
  const t = await ff.tab();
  await ff.send('browsingContext.setViewport', { context: t.context, viewport: { width: 1200, height: 800 } });
  await t.go(base + '/');
  if (opts) { await t.eval(`window.opts = ${JSON.stringify(opts)}`); }
  await t.eval(`document.getElementById('remove').focus()`);
  await t.keys(ENTER);
  await settle(150);
  return t;
}
const state = (t) => t.eval(`(() => {
  const d = document.querySelector('dialog.gi-confirm');
  const a = document.activeElement;
  return { open: !!d && d.open, role: d && d.getAttribute('role'), title: d && document.getElementById(d.getAttribute('aria-labelledby')).textContent,
    described: d && d.getAttribute('aria-describedby') && document.getElementById(d.getAttribute('aria-describedby')).textContent,
    buttons: d ? [...d.querySelectorAll('button')].map((b) => b.textContent) : [], focus: a && (a.id || a.textContent), said: window.said };
})()`);

test('it names the thing, its action the button, and opens on Cancel', async (t) => {
  if (!ff) { t.skip('no Firefox'); return; }
  const tab = await opened();
  const s = await state(tab);
  assert.deepEqual([s.open, s.role, s.title, s.buttons, s.focus], [true, 'alertdialog', 'Remove Pat from Mosier Schools?', ['Remove', 'Cancel'], 'Cancel']);
  await tab.close();
});

test('Tab and Shift+Tab stay inside it', async (t) => {
  if (!ff) { t.skip('no Firefox'); return; }
  const tab = await opened();
  const seen = [];
  for (let i = 0; i < 4; i++) { await tab.keys(TAB); seen.push((await state(tab)).focus); }
  await ff.send('input.performActions', { context: tab.context, actions: [{ type: 'key', id: 'k', actions: [{ type: 'keyDown', value: SHIFT }, { type: 'keyDown', value: TAB }, { type: 'keyUp', value: TAB }, { type: 'keyUp', value: SHIFT }] }] });
  seen.push((await state(tab)).focus);
  assert.ok(!seen.some((f) => ['before', 'remove', 'after'].includes(f)), 'the page beneath took the focus: ' + seen.join());
  assert.ok(seen.includes('Remove'), 'the action is reachable: ' + seen.join());
  await tab.close();
});

test('Escape answers false and the focus goes back to the button that opened it', async (t) => {
  if (!ff) { t.skip('no Firefox'); return; }
  const tab = await opened();
  await tab.keys(ESCAPE);
  await settle(100);
  const s = await state(tab);
  assert.deepEqual([s.open, s.said, s.focus], [false, [false], 'remove']);
  assert.equal(await tab.eval(`document.querySelectorAll('dialog').length`), 0, 'the dialog leaves the page');
  await tab.close();
});

test('Enter on the Cancel it opens on answers false; the action answers true', async (t) => {
  if (!ff) { t.skip('no Firefox'); return; }
  const tab = await opened();
  await tab.keys(ENTER);
  await settle(100);
  await tab.eval(`document.getElementById('remove').click()`);
  await settle(100);
  await tab.eval(`document.querySelector('.gi-confirm-action').click()`);
  await settle(100);
  const s = await state(tab);
  assert.deepEqual([s.open, s.said], [false, [false, true]]);
  await tab.close();
});

test('a click outside it answers false', async (t) => {
  if (!ff) { t.skip('no Firefox'); return; }
  const tab = await opened();
  await ff.send('input.performActions', { context: tab.context, actions: [{ type: 'pointer', id: 'p', parameters: { pointerType: 'mouse' },
    actions: [{ type: 'pointerMove', x: 10, y: 780 }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }] }] });
  await settle(100);
  assert.deepEqual((await state(tab)).said, [false]);
  await tab.close();
});

test('its words are the caller\'s, as text, with a line under the title named as its description', async (t) => {
  if (!ff) { t.skip('no Firefox'); return; }
  const tab = await opened({ title: 'Delete <b>dragons.jpg</b>?', action: 'Delete', cancel: 'Keep', text: 'It is in the gallery.' });
  const s = await state(tab);
  assert.deepEqual([s.title, s.described, s.buttons], ['Delete <b>dragons.jpg</b>?', 'It is in the gallery.', ['Delete', 'Keep']]);
  assert.equal(await tab.eval(`document.querySelectorAll('dialog b').length`), 0);
  await tab.close();
});

test('on a phone it fits the window, centered under a site\'s margin reset, and the buttons share a row', async (t) => {
  if (!ff) { t.skip('no Firefox'); return; }
  const tab = await opened();
  await ff.send('browsingContext.setViewport', { context: tab.context, viewport: { width: 360, height: 700 } });
  await settle(100);
  const m = await tab.eval(`(() => {
    const d = document.querySelector('dialog.gi-confirm').getBoundingClientRect();
    const [a, b] = [...document.querySelectorAll('.gi-confirm-actions .btn')].map((x) => x.getBoundingClientRect());
    return { left: d.left, right: d.right, top: d.top, bottom: d.bottom, view: document.documentElement.clientWidth, tall: innerHeight, sameRow: a.top === b.top };
  })()`);
  assert.ok(m.left >= 0 && m.right <= m.view && m.sameRow, JSON.stringify(m));
  assert.ok(Math.abs(m.left - (m.view - m.right)) <= 1 && Math.abs(m.top - (m.tall - m.bottom)) <= 1, 'centered: ' + JSON.stringify(m));
  await tab.close();
});
