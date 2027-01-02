'use strict';
// The driver (testBrowser.js): a refused command and a lost browser reject, and a page is driven as a person would.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { connect, firefox, KEY } = require('../testBrowser');
const { installed } = require('../testing');

const here = (kind) => ({ skip: !installed(kind) && kind + ' is not installed' });
const LOSE = { firefox: ['browser.close'], chromium: ['Browser.close'] };

for (const kind of /** @type {const} */ (['firefox', 'chromium'])) {
  test(kind + ': a command refused rejects, and nothing waits on a browser that is gone', here(kind), async () => {
    const b = await connect(kind);
    try {
      await assert.rejects(b.send('No.such'), /No\.such/);
      b.send(...LOSE[kind]).catch(() => {});
      const asked = Array.from({ length: 200 }, () => b.send(kind === 'firefox' ? 'session.status' : 'Runtime.evaluate', { expression: 'new Promise(() => {})', awaitPromise: true }));
      await assert.rejects(Promise.all(asked), /went away|crashed/);
      await assert.rejects(b.send('Page.enable'), /went away|crashed/);
    } finally { await b.close(); }
  });
}

test('firefox: a page clicked, typed into, waited on and heard', here('firefox'), async () => {
  const page = await firefox({ pointer: 'mouse' });
  try {
    await page.preload(() => { /** @type {any} */ (window).early = 1; });
    await page.go('data:text/html,' + encodeURIComponent('<input id="i"><button id="b" onclick="setTimeout(() => { b.textContent = i.value; missing(); }, 100)">Go</button>'));
    assert.equal(await page.eval('window.early'), 1);
    await page.click('#i');
    await page.type('ab' + KEY.backspace + 'c');
    await page.keys(KEY.shift, 'd');
    await page.click('#b');
    await page.until('b.textContent.startsWith("ac")', 'the button says what was typed');
    assert.match(page.errors().join(), /missing is not defined/);
    await assert.rejects(page.until('false', 'a thing that never is', 100), /never: a thing that never is/);
    await assert.rejects(page.click('#none'), /nothing matches #none/);
    const load = page.loaded();
    await page.eval('void setTimeout(() => location.reload())');
    await load;
    const other = await page.tab();
    await other.go('data:text/html,<title>two</title>');
    assert.equal(await other.eval('document.title'), 'two');
    await other.close();
  } finally { await page.close(); }
});
