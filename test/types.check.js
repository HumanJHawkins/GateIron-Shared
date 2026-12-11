'use strict';
// Checked by tsc (npm run check:types), never run: each @ts-expect-error fails the check if the types stop catching it.
const { readTab } = require('gateiron-shared/tabs');
const { createPrefs } = require('gateiron-shared/prefs');
const { topBar } = require('gateiron-shared');
const { readContact } = require('gateiron-shared/contact');
const { fromPrefs } = require('gateiron-shared/settings');

const tab = readTab({ url: '/x', headers: {} }, { default: null, keys: [] });
/** @type {string | null} */
const key = tab.key;
// @ts-expect-error readTab's answer has no `account`
const wrong = tab.account;
// @ts-expect-error source is one of four words
tab.source = 'cookie';

const p = createPrefs({ gateiron: 'https://GateIron.com', clientId: 'a', clientSecret: 'b', ns: 'nhs' });
p.prefs.get('sub', { org: 'o1' }).then((answer) => {
  /** @type {boolean} */
  const sound = answer.values['nhs.sound'].value;
  // @ts-expect-error an answer's values are keyed, with no top-level value
  return [sound, answer.value];
});
// @ts-expect-error createPrefs needs ns
createPrefs({ gateiron: 'https://GateIron.com', clientId: 'a', clientSecret: 'b' });

// @ts-expect-error a nav item needs a label
topBar({ nav: [{ href: '/' }] });

const c = readContact({});
if (c.fields) { c.fields.subject.trim(); }
// @ts-expect-error the fields are name, email, subject and message
if (c.fields) { c.fields.body.trim(); }

// @ts-expect-error fromPrefs answers categories, each with rows
fromPrefs(null)[0].keys;

module.exports = { key, wrong };
