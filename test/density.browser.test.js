'use strict';
// density.js in headless Firefox: the density in use from the person's value for the pointer, the tokens and layout
// that follow it, and the account menu's buttons saving a change for that pointer alone. Skipped without Firefox.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const brand = require('..');
const { firefox } = require('./lib/firefox');

const ASSET = (f) => fs.readFileSync(path.join(__dirname, '..', 'assets', f));
/** @type {any[]} */
const saves = [];
let failSaves = false;
const server = http.createServer((req, res) => {
  const u = new URL(req.url || '/', 'http://x');
  if (/^\/brand\/[a-z]+\.(css|js)$/.test(u.pathname)) {
    res.writeHead(200, { 'content-type': u.pathname.endsWith('.css') ? 'text/css' : 'text/javascript' });
    res.end(ASSET(path.basename(u.pathname)));
    return;
  }
  if (u.pathname === '/save' && req.method === 'PATCH') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => { saves.push(JSON.parse(body)); res.writeHead(failSaves ? 500 : 200, { 'content-type': 'application/json' }); res.end('{}'); });
    return;
  }
  if (u.pathname !== '/') { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(brand.page({
    title: 'd', assets: { base: '/brand' },
    densityTouch: /** @type {any} */ (u.searchParams.get('touch') || undefined), densityMouse: /** @type {any} */ (u.searchParams.get('mouse') || undefined),
    account: { name: 'Ada', email: 'ada@example.test', menu: [{ href: '/p', label: 'Profile' }], density: { saveUrl: '/save' } },
    bodyHtml: '<table><tr><td id="cell">Ada <span class="gi-sub" id="sub">ada@example.test</span></td></tr></table><input id="field">',
  }));
});

/** @type {any} */
let ff;
let base = '';
test.before(async () => {
  ff = await firefox();
  if (!ff) { return; }
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(null)));
  base = 'http://127.0.0.1:' + /** @type {any} */ (server.address()).port;
});
test.after(async () => { if (ff) { await ff.close(); } server.close(); });

const state = (t) => t.eval(`({ density: document.documentElement.dataset.giDensity, pointer: document.documentElement.dataset.giPointer,
  pad: getComputedStyle(document.documentElement).getPropertyValue('--gi-field-pad-y').trim(),
  sub: getComputedStyle(document.getElementById('sub')).display,
  checked: [...document.querySelectorAll('[aria-checked="true"]')].map((b) => b.dataset.giDensityChoice),
  label: [...document.querySelectorAll('.gi-account-density-label > span')].filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.textContent) })`);
const pause = (t) => t.eval('new Promise((r) => setTimeout(r, 300))');

test('the density in use is the person\'s value for this pointer, else its default, and the page follows it', async (t) => {
  if (!ff) { t.skip('Firefox is not installed'); return; }
  const tab = await ff.tab();
  await tab.go(base + '/');
  const first = await state(tab);
  const mouse = first.pointer === 'mouse';
  assert.equal(first.density, mouse ? 'compact' : 'cozy', 'signed out: the pointer\'s default');
  assert.equal(first.pad, mouse ? '0.2rem' : '0.55rem');
  assert.deepEqual(first.label, [mouse ? 'Density with a Mouse' : 'Density on Touch Screens']);
  assert.deepEqual(first.checked, [first.density]);

  // The other pointer's value never applies here.
  await tab.go(base + '/?' + (mouse ? 'mouse=medium&touch=compact' : 'touch=medium&mouse=cozy'));
  const own = await state(tab);
  assert.equal(own.density, 'medium');
  assert.equal(own.pad, '0.375rem');
  assert.equal(own.sub, 'inline', 'a record\'s second line sits beside it at Medium');

  await tab.eval(`GateIronDensity.set('cozy')`);
  const cozy = await state(tab);
  assert.equal(cozy.density, 'cozy');
  assert.equal(cozy.sub, 'block', 'and under it at Cozy');
  assert.deepEqual(cozy.checked, ['cozy']);
  await tab.eval(`GateIronDensity.set('compact')`);
  const field = await tab.eval(`document.getElementById('field').getBoundingClientRect().height`);
  assert.ok(field >= 24, 'a field is never under 24px: ' + field);
  await tab.close();
});

test('a press in the account menu changes the page and saves that pointer\'s key alone; a failed save puts it back', async (t) => {
  if (!ff) { t.skip('Firefox is not installed'); return; }
  const tab = await ff.tab();
  await tab.go(base + '/?touch=cozy&mouse=compact');
  const pointer = await tab.eval('GateIronDensity.pointer()');
  const key = pointer === 'mouse' ? 'ui.densityMouse' : 'ui.densityTouch';
  const other = pointer === 'mouse' ? 'touch' : 'mouse';
  saves.length = 0;
  await tab.eval(`(document.querySelector('details.gi-account').open = true, document.querySelector('[data-gi-density-choice="medium"]').click(), 0)`);
  assert.equal((await state(tab)).density, 'medium');
  await pause(tab);
  assert.deepEqual(saves, [{ ns: 'ui', set: { [key]: 'medium' } }]);
  assert.equal(await tab.eval(`document.documentElement.getAttribute('data-gi-density-${other}')`), other === 'mouse' ? 'compact' : 'cozy', 'the other pointer\'s value is untouched');
  assert.equal(await tab.eval(`document.querySelector('details.gi-account').open`), true, 'the menu stays open');

  failSaves = true;
  await tab.eval(`(document.querySelector('[data-gi-density-choice="cozy"]').click(), 0)`);
  await pause(tab);
  failSaves = false;
  assert.equal((await state(tab)).density, 'medium', 'back as it was');
  assert.equal(await tab.eval(`!document.querySelector('[data-gi-density-status]').hidden`), true);

  // Right arrow moves to the next button and chooses it.
  await tab.eval(`(document.querySelector('[data-gi-density-choice="medium"]').focus(), 0)`);
  await tab.keys('');
  assert.equal((await state(tab)).density, 'compact');
  assert.equal(await tab.eval('document.activeElement.dataset.giDensityChoice'), 'compact');
  await tab.close();
});

test('a lab step shows in this browser in place of the person\'s density, its controls its height, until lab(null)', async (t) => {
  if (!ff) { t.skip('Firefox is not installed'); return; }
  const tab = await ff.tab();
  await tab.go(base + '/?touch=medium&mouse=medium');
  const root = () => tab.eval(`[document.documentElement.dataset.giDensity, document.documentElement.dataset.giLayout]`);
  assert.deepEqual(await root(), ['medium', 'rows']);
  assert.equal(await tab.eval(`GateIronDensity.lab('lab7')`), 'lab7');
  assert.deepEqual(await root(), ['lab7', 'cards']);
  const tall = await tab.eval(`document.getElementById('field').getBoundingClientRect().height`);
  assert.ok(tall >= 64, 'a field at step 7 is 64px or more: ' + tall);
  await tab.go(base + '/?touch=medium&mouse=medium');
  assert.deepEqual(await root(), ['lab7', 'cards'], 'kept for the next page');
  assert.deepEqual(await tab.eval(`[...document.querySelectorAll('[aria-checked="true"]')].map((b) => b.dataset.giDensityChoice)`), ['medium'], 'the menu still shows the person\'s own');
  assert.equal(await tab.eval(`GateIronDensity.lab('lab1')`), 'lab1');
  assert.deepEqual(await root(), ['lab1', 'tight']);
  assert.equal(await tab.eval(`GateIronDensity.lab('nonsense')`), null, 'anything else ends it');
  assert.deepEqual(await root(), ['medium', 'rows']);
  await tab.close();
});
