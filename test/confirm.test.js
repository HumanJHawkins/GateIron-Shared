'use strict';
// confirm.js and confirm.css on their own: GateIron's words as the defaults, and a stylesheet that styles nothing but
// its own gi-confirm classes, in role tokens and its own, so it follows the theme.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const confirm = require('../assets/confirm.js');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'assets', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the words a person reads are options, with GateIron\'s as the defaults', () => {
  assert.equal(typeof confirm.confirm, 'function');
  assert.deepEqual(confirm.WORDS, { action: 'Continue', cancel: 'Cancel' });
});

test('confirm.css styles nothing outside .gi-confirm', () => {
  const selectors = [];
  for (const m of read('confirm.css').matchAll(/([^{}]+)\{/g)) {
    const s = m[1].trim();
    if (s && !s.startsWith('@')) { selectors.push(...s.split(',').map((x) => x.trim())); }
  }
  assert.ok(selectors.length > 5);
  assert.deepEqual(selectors.filter((s) => !/^\.gi-confirm/.test(s)), []);
});

test('confirm.css draws in role tokens and its own, so it follows the theme', () => {
  const chrome = read('chrome.css');
  const roles = new Set([...chrome.match(/:root\.gi-dark,[^{]*\{([^}]*)\}/)[1].matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]).concat('--radius'));
  const css = read('confirm.css');
  assert.deepEqual([...css.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]).filter((t) => !t.startsWith('--gi-confirm-') && !roles.has(t)), []);
  assert.deepEqual(css.match(/#[0-9a-f]{3,8}\b|rgba?\((?!0, 0, 0, )[^)]*\)/gi) || [], [], 'no fixed colour but the scrim\'s black');
});
