'use strict';
// The Preferences page's parts: settingsHtml's text rows, source lines, modes and list layout;
// fromPrefs over GateIron's preferences API; prefsNavHtml; page()'s reduceMotion.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { settingsHtml, fromPrefs, prefRow, prefUpdate } = require('gateiron-shared/settings');
const { prefsNavHtml } = require('gateiron-shared/prefsNav');
const { page } = require('gateiron-shared');

const PERSON = {
  version: 7, ns: 'nue',
  sections: [{ id: 'work', label: 'Work', order: 20 }, { id: 'notifications', label: 'Notifications', order: 10 }],
  keys: [
    { key: 'nue.notifications.digest', type: 'choice', choices: ['off', 'daily', 'weekly'], label: 'Email summary', help: 'A summary.', section: 'notifications', order: 10,
      default: 'daily', value: 'weekly', source: 'yours', lockedBy: null, search: ['digest'] },
    { key: 'nue.notifications.sound', type: 'bool', label: 'Sound', section: 'notifications', order: 5, default: true, value: false, source: 'enforced', lockedBy: { orgId: 'o1', name: 'Hood <River> SD' } },
    { key: 'nue.work.days', type: 'int', min: 1, max: 60, label: 'Days', section: 'work', order: 1, default: 7, value: 9, source: 'org-default', lockedBy: null, from: { orgId: 'o2', name: 'Westside' } },
    { key: 'nue.work.note', type: 'text', maxLength: 600, multiline: true, label: 'Note', section: 'work', order: 2, default: '', value: '', source: 'default', lockedBy: null },
    { key: 'nue.misc.size', type: 'choice', choices: ['a', 'b', 'c', 'd', 'e'], label: 'Size', section: 'gone', order: 1, default: 'a', value: 'a', source: 'default', lockedBy: null }],
};

test('fromPrefs: sections in order, keys in order, a key in no section under Other, types mapped', () => {
  const cats = fromPrefs(PERSON);
  assert.deepEqual(cats.map((c) => c.id), ['notifications', 'work', 'other']);
  assert.deepEqual(cats[0].rows.map((r) => r.id), ['nue.notifications.sound', 'nue.notifications.digest']);
  const [sound, digest] = cats[0].rows;
  assert.equal(sound.type, 'switch');
  assert.equal(sound.locked, 'Set by Hood <River> SD and locked');
  assert.equal(digest.type, 'radio');
  assert.deepEqual(digest.options.map((o) => o.label), ['Off', 'Daily', 'Weekly']);
  assert.equal(digest.modified, true);
  assert.equal(digest.source, '');
  assert.deepEqual(digest.keywords, ['digest']);
  const [days, note] = cats[1].rows;
  assert.deepEqual([days.type, days.min, days.max, days.source, days.modified], ['number', 1, 60, 'From Westside’s default', false]);
  assert.deepEqual([note.type, note.maxLength, note.multiline, note.source], ['text', 600, true, 'Default']);
  assert.equal(cats[2].rows[0].type, 'select', 'more than four choices is a select');
});

test('fromPrefs: per-site view, the org page, words and choice labels', () => {
  const ui = { key: 'ui.theme', type: 'choice', choices: ['system', 'light', 'dark'], label: 'Theme', section: 'display', default: 'system' };
  assert.deepEqual([prefRow({ ...ui, value: 'dark', source: 'yours-here' }).source, prefRow({ ...ui, value: 'dark', source: 'yours-here' }).modified], ['This site only', true]);
  const here = prefRow({ ...ui, value: 'dark', source: 'yours' }, { here: true });
  assert.deepEqual([here.source, here.modified], ['Same as all sites', false]);
  assert.equal(prefRow({ ...ui, value: 'dark', source: 'yours-here' }, { here: true }).modified, true);
  const org = { key: 'nue.notifications.digest', type: 'choice', choices: ['off', 'daily'], label: 'Email summary', default: 'daily', scope: 'person+org', enforceable: true };
  const set = prefRow({ ...org, value: 'off', source: 'set-here', mode: 'enforced', from: null }, { org: true });
  assert.deepEqual([set.modified, set.source, set.mode, set.modes.map((m) => m.value)], [true, '', 'enforced', ['default', 'enforced']]);
  const inherited = prefRow({ ...org, enforceable: false, value: 'off', source: 'inherited', mode: 'default', from: { orgId: 'd', name: 'District' } }, { org: true });
  assert.deepEqual([inherited.modified, inherited.source, inherited.modes.length], [false, 'From District', 1]);
  const orgScope = prefRow({ key: 'nue.work.mode', type: 'choice', choices: ['task', 'issue'], scope: 'org', default: 'task', value: 'task', source: 'default', mode: null }, { org: true });
  assert.deepEqual([orgScope.modes, orgScope.source], [undefined, 'Default']);
  const worded = prefRow({ ...ui, value: 'dark', source: 'enforced', lockedBy: null }, { words: { sourceLocked: 'Fixed by {org}', someOrg: 'your school' }, choiceLabels: { 'ui.theme': { dark: 'Night' } } });
  assert.equal(worded.locked, 'Fixed by your school');
  assert.equal(worded.options[2].label, 'Night');
  assert.deepEqual(prefUpdate({ ...ui, value: 'light', source: 'org-default', from: { name: 'D' } }), { value: 'light', source: 'From D’s default', modified: false, mode: undefined });
});

test('settingsHtml list: no sidebar, every category, rows carry their key as id, source line, text and mode controls', () => {
  const cats = fromPrefs(PERSON);
  cats[1].rows.push(prefRow({ key: 'nue.work.lock', type: 'bool', label: 'Lock', default: false, value: true, scope: 'person+org', enforceable: true, source: 'set-here', mode: 'default' }, { org: true }));
  const html = settingsHtml({ layout: 'list', categories: cats, title: 'NotUserError' });
  assert.ok(html.includes('data-gi-list') && !html.includes('gi-settings-side') && !html.includes('data-gi-settings-back'));
  assert.ok(html.includes('<h1 class="gi-settings-title">NotUserError</h1>'));
  assert.ok(html.includes('id="nue.notifications.digest" data-gi-row="nue.notifications.digest"'));
  assert.ok(html.includes('data-gi-modified-by-site'));
  assert.ok(/gi-settings-is-modified"[^>]*data-gi-row="nue.notifications.digest"/.test(html), 'the person’s own value is marked');
  assert.ok(!/gi-settings-is-modified"[^>]*data-gi-row="nue.work.days"/.test(html), 'an organization default is not the person’s own');
  assert.ok(html.includes('<p class="gi-settings-source" data-gi-row-source>From Westside’s default</p>'));
  assert.ok(html.includes('<p class="gi-settings-source" data-gi-row-source hidden></p>'), 'an empty source line waits, hidden');
  assert.ok(html.includes('<textarea id="gi-set-nue.work.note" rows="3" maxlength="600"></textarea>'));
  assert.ok(html.includes('Set by Hood &lt;River&gt; SD and locked'));
  assert.ok(html.includes('<select class="gi-settings-mode" id="gi-set-nue.work.lock-mode" aria-label="Applies as: Lock"><option value="default" selected>Default for people</option><option value="enforced">Locked for people</option></select>'));
  assert.ok(settingsHtml({ categories: [{ id: 'a', label: 'A', rows: [{ id: 't', label: 'T', type: 'text', value: 'x"y', default: '' }] }] })
    .includes('<input type="text" id="gi-set-t" value="x&quot;y">'));
  assert.ok(settingsHtml({ layout: 'list', categories: [] }).includes('gi-settings-empty'));
});

test('prefsNavHtml: groups, the current item with its sections, external items, escaped', () => {
  const nav = { groups: [
    { id: 'you', label: 'You', items: [{ id: 'account', label: 'Account', href: 'profile' }, { id: 'ui', label: 'Display and Accessibility', href: 'prefs/ui', current: true,
      sections: [{ id: 'display', label: 'Display', href: 'prefs/ui#display' }] }] },
    { id: 'org:1', label: 'Hood <River>', items: [{ id: 'groups', label: 'Groups', href: 'https://NotUserError.com/settings/groups?org=1&x=2', external: true }] }] };
  const html = prefsNavHtml(nav);
  assert.ok(html.includes('<nav class="gi-prefs-nav" data-gi-prefs-nav aria-label="Preferences">'));
  assert.ok(html.includes('<span class="gi-prefs-nav-toggle-text">Display and Accessibility</span>'), 'the phone button names the open item');
  assert.ok(html.includes('<a href="prefs/ui" data-gi-item="ui" aria-current="page">Display and Accessibility</a><ul class="gi-prefs-nav-sections"><li><a href="prefs/ui#display" data-gi-section="display">Display</a>'));
  assert.ok(!html.includes('data-gi-item="account" aria-current'));
  assert.ok(html.includes('>Hood &lt;River&gt;</p>'));
  assert.ok(html.includes('href="https://NotUserError.com/settings/groups?org=1&amp;x=2" data-gi-item="groups" class="gi-prefs-nav-external"'));
  const mine = prefsNavHtml(nav, { current: 'groups', navLabel: 'Settings', menuLabel: 'Menu' });
  assert.ok(mine.includes('data-gi-item="groups" class="gi-prefs-nav-external" aria-current="page"') && !mine.includes('data-gi-item="ui" aria-current'), 'current by option wins');
  assert.ok(mine.includes('aria-label="Settings"'));
  assert.ok(prefsNavHtml({ groups: [] }, { menuLabel: 'Menu' }).includes('>Menu</span>'), 'nothing open: the menu word');
});

test('prefsNavHtml with a list address: the list screen, and a back link in place of the button on every other page', () => {
  const nav = { groups: [{ id: 'you', label: 'You', items: [{ id: 'account', label: 'Account', href: 'profile' }, { id: 'ui', label: 'Display', href: 'prefs/ui' }] }] };
  const home = prefsNavHtml(nav, { list: 'prefs', current: 'prefs' });
  assert.ok(home.startsWith('<nav class="gi-prefs-nav gi-prefs-nav-home" data-gi-prefs-nav data-gi-list aria-label="Preferences">'));
  assert.ok(!home.includes('gi-prefs-nav-toggle') && !home.includes('gi-prefs-nav-back') && !home.includes('aria-current'));
  assert.ok(prefsNavHtml(nav, { list: 'prefs' }).includes('gi-prefs-nav-home'), 'nothing current: the list screen');
  const page = prefsNavHtml(nav, { list: 'prefs?as=1&x=2', current: 'prefs/ui', backLabel: 'Settings' });
  assert.ok(page.startsWith('<nav class="gi-prefs-nav" data-gi-prefs-nav data-gi-list aria-label="Preferences"><a class="gi-prefs-nav-back" href="prefs?as=1&amp;x=2"><span aria-hidden="true">‹ </span>Settings</a>'));
  assert.ok(!page.includes('gi-prefs-nav-toggle') && page.includes('data-gi-item="ui" aria-current="page"'));
  assert.ok(prefsNavHtml(nav, { list: 'prefs', current: 'prefs/org/x/units' }).includes('gi-prefs-nav-back'), 'a page not in the list still goes back to it');
  assert.ok(prefsNavHtml(nav, { list: 'prefs', current: 'ui' }).includes('>Preferences</a>'), 'the back link is named as the list');
});

test('page(): reduceMotion reduce and full mark the root; system marks nothing', () => {
  assert.ok(page({ title: 't', reduceMotion: 'reduce' }).includes('<html lang="en" data-reduce-motion="on">'));
  assert.ok(page({ title: 't', reduceMotion: 'full', theme: 'dark' }).includes('<html lang="en" data-gi-theme="dark" data-reduce-motion="off">'));
  assert.ok(page({ title: 't', reduceMotion: 'system' }).includes('<html lang="en">'));
});

test('prefRow: an int the manifest marks as a slider draws as one, with its value beside it (GN-3236)', () => {
  const vol = { key: 'nhs.site.volume', type: 'int', min: 0, max: 100, control: 'slider', label: 'Volume', default: 70, value: 40, source: 'yours' };
  const row = prefRow(vol);
  assert.deepEqual([row.type, row.min, row.max, row.step], ['range', 0, 100, 1]);
  const html = settingsHtml({ categories: [{ id: 'site', label: 'Site', rows: [row] }] });
  assert.match(html, /<input type="range" id="[^"]+" value="40" min="0" max="100" step="1">/);
  assert.match(html, /<output class="gi-settings-range-value"[^>]*>40<\/output>/);
  assert.equal(prefRow({ ...vol, control: undefined }).type, 'number', 'without the hint it stays a number box');
});
