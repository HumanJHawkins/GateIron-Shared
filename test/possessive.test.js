'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { possessive } = require('../assets/possessive.js');

test('possessive: ’s, an apostrophe alone after a final s, nothing after a possessive', () => {
  assert.strictEqual(possessive('Hood River District'), 'Hood River District’s');
  assert.strictEqual(possessive('Gorge Valley Schools'), 'Gorge Valley Schools’');
  assert.strictEqual(possessive("St. Mary's"), "St. Mary's");
  assert.strictEqual(possessive('St. Mary’s'), 'St. Mary’s');
  assert.strictEqual(possessive(''), '’s');
});
