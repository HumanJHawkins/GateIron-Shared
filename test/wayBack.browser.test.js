'use strict';
// wayBack.js in headless Firefox: a marked link followed carries the address the page has at that moment, an unmarked
// one carries nothing. Skipped without Firefox.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { firefox } = require('../testBrowser');
const { settingsHtml } = require('../assets/settings.js');

const ASSET = (f) => fs.readFileSync(path.join(__dirname, '..', 'assets', f));
let base;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (/^\/(wayBack|settings)\.js$/.test(url.pathname)) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(ASSET(url.pathname.slice(1))); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(url.pathname !== '/settings' ? '<!doctype html><title>there</title>'
    : `<!doctype html><html lang="en"><title>s</title><script src="/wayBack.js" defer></script><script src="/settings.js" defer></script>
<a id="plain" href="${base}/plain">Plain</a>${settingsHtml({ from: 'nue', accountHref: base + '/prefs/account?as=s1',
    categories: [{ id: 'one', label: 'One', rows: [] }, { id: 'two', label: 'Two', rows: [] }] })}</html>`);
});
let ff;
test.before(async () => {
  ff = await firefox();
  if (!ff) { return; }
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (ff) { await ff.close(); } server.close(); });

async function follow(tab, sel, title) {
  await tab.eval(`setTimeout(() => document.querySelector(${JSON.stringify(sel)}).click(), 0), 1`);
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 50));
    const at = await tab.eval('document.title + " " + location.href').catch(() => '');
    if (at.startsWith(title + ' ')) { return new URL(at.slice(title.length + 1)); }
  }
  throw new Error('the link went nowhere');
}

test('a marked link carries the page as it is when followed, an unmarked one nothing', async (t) => {
  if (!ff) { return t.skip('no Firefox'); }
  const tab = await ff.tab();
  await tab.go(base + '/settings?a=1&b=2');
  await tab.eval(`location.hash = 'two', 1`);
  const at = await follow(tab, '.gi-settings-account', 'there');
  assert.equal(at.pathname, '/prefs/account');
  assert.deepEqual([...at.searchParams], [['as', 's1'], ['from', 'nue'], ['back', base + '/settings?a=1&b=2#two']]);
  await tab.go(base + '/settings');
  assert.equal((await follow(tab, '#plain', 'there')).search, '');
  await tab.close();
});
