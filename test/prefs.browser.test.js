'use strict';
// The Preferences page's parts in headless Firefox: a list's saves with what the site made of them,
// a mode change, a # naming a row, and prefsNav folding into a menu or drilling down on a phone. Skipped without Firefox.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { firefox } = require('../testBrowser');
const { settingsHtml, fromPrefs } = require('../assets/settings.js');
const { prefsNavHtml } = require('../assets/prefsNav.js');

const ASSET = (f) => fs.readFileSync(path.join(__dirname, '..', 'assets', f));
const ANSWER = { sections: [{ id: 'work', label: 'Work', order: 1 }], keys: [
  { key: 'w.digest', type: 'choice', choices: ['off', 'daily'], label: 'Digest', section: 'work', order: 1, default: 'daily', value: 'daily', source: 'default', scope: 'person+org', enforceable: true, mode: 'default' },
  { key: 'w.note', type: 'text', maxLength: 20, label: 'Note', section: 'work', order: 2, default: '', value: 'hi', source: 'set-here', scope: 'org', mode: 'value' }] };
const NAV = { groups: [{ id: 'you', label: 'You', items: [{ id: 'account', label: 'Account', href: '#' }, { id: 'ui', label: 'Display', href: '#', current: true }] }] };
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>p</title>
<link rel="stylesheet" href="/chrome.css"><link rel="stylesheet" href="/settings.css"><link rel="stylesheet" href="/prefsNav.css">
<script src="/settings.js" defer></script><script src="/prefsNav.js" defer></script><script src="/page.js" defer></script></head>
<body><main id="main">${prefsNavHtml(NAV)}${settingsHtml({ layout: 'list', categories: fromPrefs(ANSWER, { org: true }) })}</main></body></html>`;
// The drill-down: /list is the list's own address, /ui a page of it.
const DRILL = (current) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>d</title>
<link rel="stylesheet" href="/chrome.css"><link rel="stylesheet" href="/prefsNav.css"><script src="/prefsNav.js" defer></script></head>
<body><main id="main"><div class="side"><input type="search" id="q" data-gi-prefs-list>${prefsNavHtml(NAV, { list: '/list', current })}</div>
<div id="page" data-gi-prefs-page><h1>Display</h1><p>Rows</p></div></main></body></html>`;
const PAGE_JS =`window.answer = true; window.update = null; window.told = [];
document.addEventListener('gi-settings-change', function (e) {
  window.told.push({ id: e.detail.id, value: e.detail.value, reset: e.detail.reset, mode: e.detail.mode });
  e.detail.done(window.answer, window.update);
});`;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const files = { '/chrome.css': ['text/css', 'chrome.css'], '/settings.css': ['text/css', 'settings.css'], '/prefsNav.css': ['text/css', 'prefsNav.css'],
    '/settings.js': ['text/javascript', 'settings.js'], '/prefsNav.js': ['text/javascript', 'prefsNav.js'] };
  if (files[url.pathname]) { res.writeHead(200, { 'content-type': files[url.pathname][0] }); res.end(ASSET(files[url.pathname][1])); return; }
  if (url.pathname === '/page.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(PAGE_JS); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(url.pathname === '/list' ? DRILL('/list') : url.pathname === '/ui' ? DRILL('ui') : PAGE);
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
const visible = (t, sel) => t.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && getComputedStyle(e).display !== 'none' && !e.closest('[hidden]'); })()`);

test('a list: a save takes the site’s update; a mode change carries the mode; a refused one puts both back', async (t) => {
  if (!ff) { return t.skip('no Firefox'); }
  const tab = await ff.tab();
  await ff.send('browsingContext.setViewport', { context: tab.context, viewport: { width: 1200, height: 800 } });
  await tab.go(base + '/');
  const row = '[data-gi-row="w.digest"]';
  assert.equal(await visible(tab, row), true);
  assert.equal(await tab.eval(`document.querySelector('${row} [data-gi-row-source]').textContent`), 'Default');
  await tab.eval(`window.update = { source: '', modified: true }`);
  await tab.eval(`(() => { const r = document.querySelector('${row} input[value=off]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await settle(100);
  assert.deepEqual((await tab.eval('window.told')).at(-1), { id: 'w.digest', value: 'off', reset: false, mode: 'default' });
  assert.equal(await visible(tab, `${row} [data-gi-row-source]`), false, 'the source line follows the update');
  assert.equal(await tab.eval(`document.querySelector('${row}').classList.contains('gi-settings-is-modified')`), true);
  await tab.eval(`(() => { const m = document.querySelector('${row} .gi-settings-mode'); m.value = 'enforced'; m.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await settle(100);
  assert.deepEqual((await tab.eval('window.told')).at(-1), { id: 'w.digest', value: 'off', reset: false, mode: 'enforced' });
  await tab.eval(`window.answer = false`);
  await tab.eval(`(() => { const m = document.querySelector('${row} .gi-settings-mode'); m.value = 'default'; m.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await settle(100);
  assert.equal(await tab.eval(`document.querySelector('${row} .gi-settings-mode').value`), 'enforced', 'refused: the saved mode comes back');
  await tab.eval(`(window.answer = true, window.update = { value: 'daily', source: 'Default', modified: false })`);
  await tab.eval(`document.querySelector('${row} .gi-settings-reset').click()`);
  await settle(100);
  assert.deepEqual((await tab.eval('window.told')).at(-1), { id: 'w.digest', value: 'daily', reset: true, mode: 'enforced' });
  assert.equal(await tab.eval(`document.querySelector('${row}').classList.contains('gi-settings-is-modified')`), false);
  assert.equal(await tab.eval(`document.querySelector('${row} [data-gi-row-source]').textContent`), 'Default');
  const note = '[data-gi-row="w.note"]';
  await tab.eval(`(window.update = null, (() => { const i = document.querySelector('${note} input'); i.value = 'there'; i.dispatchEvent(new Event('change', { bubbles: true })); })())`);
  await settle(100);
  assert.deepEqual((await tab.eval('window.told')).at(-1), { id: 'w.note', value: 'there', reset: false });
  await tab.close();
});

test('a list opened at #<key>: that row is marked and its control focused', async (t) => {
  if (!ff) { return t.skip('no Firefox'); }
  const tab = await ff.tab();
  await tab.go(base + '/#w.note');
  await settle(100);
  assert.equal(await tab.eval(`document.querySelector('[data-gi-row="w.note"]').classList.contains('gi-settings-is-target')`), true);
  assert.equal(await tab.eval(`document.activeElement.id`), 'gi-set-w.note');
  await tab.close();
});

test('prefsNav: a list on a wide screen; on a phone a button naming the open item that opens and closes it', async (t) => {
  if (!ff) { return t.skip('no Firefox'); }
  const tab = await ff.tab();
  await ff.send('browsingContext.setViewport', { context: tab.context, viewport: { width: 1200, height: 800 } });
  await tab.go(base + '/');
  assert.equal(await visible(tab, '.gi-prefs-nav-toggle'), false);
  assert.equal(await visible(tab, '.gi-prefs-nav-list'), true);
  await ff.send('browsingContext.setViewport', { context: tab.context, viewport: { width: 390, height: 844 } });
  await settle(100);
  assert.equal(await visible(tab, '.gi-prefs-nav-toggle'), true);
  assert.equal(await visible(tab, '.gi-prefs-nav-list'), false);
  assert.equal(await tab.eval(`document.querySelector('.gi-prefs-nav-toggle').textContent`), 'Display');
  await tab.eval(`document.querySelector('.gi-prefs-nav-toggle').click()`);
  assert.equal(await visible(tab, '.gi-prefs-nav-list'), true);
  assert.equal(await tab.eval(`document.querySelector('.gi-prefs-nav-toggle').getAttribute('aria-expanded')`), 'true');
  assert.equal(await tab.eval(`document.documentElement.scrollWidth <= 390`), true, 'nothing runs off the edge');
  await tab.eval(`document.querySelector('.gi-prefs-nav a').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  assert.equal(await visible(tab, '.gi-prefs-nav-list'), false);
  await tab.close();
});

test('prefsNav with a list address: on a phone the list alone, then each page with a back link; on a wide screen as before', async (t) => {
  if (!ff) { return t.skip('no Firefox'); }
  const tab = await ff.tab();
  await ff.send('browsingContext.setViewport', { context: tab.context, viewport: { width: 390, height: 844 } });
  await tab.go(base + '/list');
  assert.equal(await visible(tab, '.gi-prefs-nav-list'), true, 'the list is the screen');
  assert.equal(await visible(tab, '#page'), false, 'no page beneath it');
  assert.equal(await visible(tab, '#q'), true, 'its search box with it');
  assert.equal(await visible(tab, '.gi-prefs-nav-back'), false);
  assert.equal(await tab.eval(`document.querySelector('.gi-prefs-nav-list a').getBoundingClientRect().height >= 44`), true, 'rows a thumb can hit');
  assert.equal(await tab.eval(`document.documentElement.scrollWidth <= 390`), true, 'nothing runs off the edge');
  await tab.go(base + '/ui');
  assert.equal(await visible(tab, '.gi-prefs-nav-back'), true, 'a page: the back link');
  assert.equal(await tab.eval(`document.querySelector('.gi-prefs-nav-back').getAttribute('href')`), '/list');
  assert.equal(await visible(tab, '.gi-prefs-nav-list'), false);
  assert.equal(await visible(tab, '#q'), false, 'the search box stays with the list');
  assert.equal(await visible(tab, '#page'), true);
  await tab.eval(`GateIronPrefsNav.focusHeading(document.querySelector('#page h1'))`);
  assert.equal(await tab.eval(`document.activeElement.tagName + document.activeElement.getAttribute('tabindex')`), 'H1-1', 'the heading takes the focus');
  await tab.eval(`document.querySelector('.gi-prefs-nav-back').click()`);
  await settle(300);
  assert.equal(await tab.eval(`location.pathname`), '/list', 'the back link is a real link');
  await ff.send('browsingContext.setViewport', { context: tab.context, viewport: { width: 1200, height: 800 } });
  await tab.go(base + '/ui');
  assert.equal(await visible(tab, '.gi-prefs-nav-back'), false);
  assert.equal(await visible(tab, '.gi-prefs-nav-list'), true);
  assert.equal(await visible(tab, '#q'), true);
  assert.equal(await visible(tab, '#page'), true);
  await tab.eval(`(document.activeElement.blur(), GateIronPrefsNav.focusHeading(document.querySelector('#page h1')))`);
  assert.notEqual(await tab.eval(`document.activeElement.tagName`), 'H1', 'a wide screen keeps its focus');
  await tab.close();
});
