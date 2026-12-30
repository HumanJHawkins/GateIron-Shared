'use strict';
// npm test. The way back on a site's links to GateIron: withBack, and the links settingsHtml and prefsNavHtml mark.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { withBack } = require('gateiron-shared/wayBack');
const { settingsHtml } = require('../assets/settings.js');
const { prefsNavHtml } = require('../assets/prefsNav.js');

const HERE = 'https://site.example/u/ab/settings?q=a b&x=1#sound';

test('withBack adds from and back, keeps the query and #, and replaces an earlier way back', () => {
  const once = new URL(withBack('https://GateIron.com/prefs/ui?as=s1#theme', 'nue', HERE));
  assert.equal(once.pathname + once.hash, '/prefs/ui#theme');
  assert.deepEqual([...once.searchParams], [['as', 's1'], ['from', 'nue'], ['back', HERE]]);
  const twice = new URL(withBack(once.href, 'nue', 'https://site.example/other'));
  assert.deepEqual(twice.searchParams.getAll('back'), ['https://site.example/other']);
});

test('withBack leaves alone what is not a whole http address, and a link with no ns or page', () => {
  for (const href of ['prefs/ui', '/prefs/ui', 'mailto:a@b.example', 'javascript:alert(1)', '']) { assert.equal(withBack(href, 'nue', HERE), href); }
  assert.equal(withBack('https://GateIron.com/prefs', '', HERE), 'https://GateIron.com/prefs');
  assert.equal(withBack('https://GateIron.com/prefs', 'nue'), 'https://GateIron.com/prefs', 'no page on the server');
});

test('an ES module imports it by name', async () => {
  assert.equal(typeof (await import('gateiron-shared/wayBack')).withBack, 'function');
});

const marked = (html) => [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]).filter((a) => a.includes('data-gi-from="n&quot;s"')).map((a) => /href="([^"]*)"/.exec(a)[1]);

test('settingsHtml marks the account link and a row\'s link to GateIron, and no other', () => {
  const rows = [['prefs', 'https://GateIron.com/prefs/nhs'], ['shop', 'https://other.example/x'], ['own', '/help']]
    .map(([id, href]) => ({ id, label: id, type: 'action', actionLabel: 'Open', href }));
  const page = { categories: [{ id: 'a', label: 'A', rows }], accountHref: 'https://gateiron.com/prefs/account' };
  assert.deepEqual(marked(settingsHtml({ ...page, from: 'n"s' })), ['https://gateiron.com/prefs/account', 'https://GateIron.com/prefs/nhs']);
  assert.deepEqual(marked(settingsHtml({ categories: page.categories, from: 'n"s' })), ['https://GateIron.com/prefs/nhs'], 'with no account link');
  assert.ok(!settingsHtml(page).includes('data-gi-from'));
});

test('prefsNavHtml marks GateIron\'s items and their sections, not a site\'s own screens', () => {
  const nav = { groups: [{ id: 'you', label: 'You', items: [
    { id: 'ui', label: 'Display', href: 'https://GateIron.com/prefs/ui', sections: [{ id: 't', label: 'Theme', href: 'https://GateIron.com/prefs/ui#t' }] },
    { id: 'nue:groups', label: 'Groups', href: 'https://site.example/groups', external: true }, { id: 'rel', label: 'Rel', href: 'prefs/x' }] }] };
  assert.deepEqual(marked(prefsNavHtml(nav, { current: 'ui', from: 'n"s' })), ['https://GateIron.com/prefs/ui', 'https://GateIron.com/prefs/ui#t']);
  assert.ok(!prefsNavHtml(nav, { current: 'ui' }).includes('data-gi-from'));
});
