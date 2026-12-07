'use strict';
// editor.js in headless Firefox: a textarea marked data-editor becomes the editor with its row of buttons, the
// bundle beside it fetched with editor.js's own cache marker, every format the editor writes read back as written
// (and drawn by markdown.js as test/lib/formats.js says), typing and a button writing the textarea, and a page's
// own words and extensions. Skipped without Firefox.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { firefox } = require('./lib/firefox');
const { FORMATS } = require('./lib/formats');

// GATEIRON_ASSETS: another copy of assets/, as test/minify.test.js runs this file against the minified one.
const ASSETS = process.env.GATEIRON_ASSETS || path.join(__dirname, '..', 'assets');
const PAGE = (extra) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>e</title>
<link rel="stylesheet" href="/chrome.css"><link rel="stylesheet" href="/markdown.css"><link rel="stylesheet" href="/editor.css">
${extra || ''}<script type="module" src="/editor.js?v=7"></script></head>
<body><main><label for="body">Page Text</label><textarea id="body" data-editor="" placeholder="Write here">Some **bold** words.</textarea></main></body></html>`;
// Configures the editor before the page loads: its own word for Bold, and an extension that counts the boxes it joins.
const WORDS_JS = `import { configureEditors } from '/editor.js?v=7';
window.joined = 0;
configureEditors({ words: { bold: 'Fett' }, extensions: (ta, Tiptap) => { window.joined += 1; return [Tiptap.Extension.create({ name: 'counted' })]; } });`;

const fetched = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  fetched.push(url.pathname + url.search);
  if (url.pathname === '/' || url.pathname === '/words') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(PAGE(url.pathname === '/words' ? '<script type="module" src="/words.js"></script>\n' : ''));
    return;
  }
  if (url.pathname === '/words.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(WORDS_JS); return; }
  const file = path.join(ASSETS, path.normalize(url.pathname));
  if (!file.startsWith(ASSETS) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': file.endsWith('.css') ? 'text/css' : 'text/javascript' });
  res.end(fs.readFileSync(file));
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
async function open(tab, url) {
  await tab.go(url);
  for (let i = 0; i < 100; i++) {
    if (await tab.eval(`Boolean(document.querySelector('.editor .tiptap'))`)) { return; }
    await settle(50);
  }
  throw new Error('no editor');
}

test('a textarea marked data-editor becomes the editor; the bundle beside it comes with its cache marker', async (t) => {
  if (!ff) { return t.skip('no Firefox'); }
  const tab = await ff.tab();
  await open(tab, base + '/');
  assert.ok(fetched.includes('/vendor/tiptap/tiptap.min.js?v=7'), fetched.join(' '));
  assert.equal(await tab.eval(`document.querySelector('.editor-bar').getAttribute('role')`), 'toolbar');
  assert.equal(await tab.eval(`document.querySelector('.editor .tiptap').getAttribute('aria-label')`), 'Page Text');
  assert.equal(await tab.eval(`document.querySelector('.editor .tiptap strong').textContent`), 'bold');
  assert.equal(await tab.eval(`document.getElementById('body').getAttribute('aria-hidden')`), 'true');
  assert.equal(await tab.eval(`[...document.querySelectorAll('.editor-bar [data-cmd]')].map((b) => b.dataset.cmd).join(' ')`),
    'format bold italic underline strike code codeblock highlight colors link ordered bullet checklist outdent indent clear');
  await tab.close();
});

test('every format the editor writes is read back as written', async (t) => {
  if (!ff) { return t.skip('no Firefox'); }
  const tab = await ff.tab();
  await open(tab, base + '/');
  const back = await tab.eval(`(async () => {
    const { literalTyping, editorMarkdown } = await import('/editor.js?v=7');
    const editor = document.querySelector('.editor').editor;
    return ${JSON.stringify(FORMATS.map((f) => f[0]))}.map((src) => {
      editor.commands.setContent(literalTyping(src), { contentType: 'markdown' });
      return editorMarkdown(editor);
    });
  })()`);
  FORMATS.forEach(([src], i) => assert.equal(back[i], src));
  await tab.close();
});

test('typing and a button write the textarea as Markdown, and tell its form', async (t) => {
  if (!ff) { return t.skip('no Firefox'); }
  const tab = await ff.tab();
  await open(tab, base + '/');
  await tab.eval(`(() => { window.inputs = 0; document.getElementById('body').addEventListener('input', () => { window.inputs += 1; });
    document.querySelector('.editor').editor.commands.focus('end'); })()`);
  await settle(100);
  await tab.keys(' ', 'H', 'i');
  await settle(100);
  assert.equal(await tab.eval(`document.getElementById('body').value`), 'Some **bold** words. Hi');
  assert.ok(await tab.eval('window.inputs') > 0);
  await tab.eval(`(() => { const e = document.querySelector('.editor').editor; e.commands.setTextSelection({ from: 1, to: 5 });
    document.querySelector('.editor-bar [data-cmd="highlight"]').click(); })()`);
  await settle(50);
  assert.equal(await tab.eval(`document.getElementById('body').value`), '==Some== **bold** words. Hi');
  assert.equal(await tab.eval(`document.querySelector('.editor-bar [data-cmd="highlight"]').getAttribute('aria-pressed')`), 'true');
  await tab.close();
});

test('a page configures its own words and extensions before the editor wires its boxes', async (t) => {
  if (!ff) { return t.skip('no Firefox'); }
  const tab = await ff.tab();
  await open(tab, base + '/words');
  assert.equal(await tab.eval(`document.querySelector('.editor-bar [data-cmd="bold"]').getAttribute('aria-label')`), 'Fett');
  assert.equal(await tab.eval(`document.querySelector('.editor-bar [data-cmd="italic"]').getAttribute('aria-label')`), 'Italic');
  assert.equal(await tab.eval('window.joined'), 1);
  assert.equal(await tab.eval(`document.querySelector('.editor').editor.extensionManager.extensions.some((x) => x.name === 'counted')`), true);
  await tab.close();
});

test('a link typed without https:// leaves the form holding the editor able to send (GN-2597)', async (t) => {
  if (!ff) { return t.skip('no Firefox'); }
  const tab = await ff.tab();
  await open(tab, base + '/');
  const out = await tab.eval(`(() => {
    const form = document.createElement('form');
    document.querySelector('main').before(form);
    form.append(document.querySelector('main'));
    const e = document.querySelector('.editor').editor;
    e.commands.setTextSelection({ from: 1, to: 5 });
    const url = document.querySelector('.editor-url');
    url.value = 'example.com/x';
    url.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    return { valid: form.checkValidity(), md: document.getElementById('body').value };
  })()`);
  assert.equal(out.valid, true);
  assert.equal(out.md, '[Some](https://example.com/x) **bold** words.');
  await tab.close();
});
