'use strict';
// access.js in headless Firefox, by keyboard: a button turned off while it saves has the focus again once it is on; a
// removed row leaves it on the next row's same button, the last row on the row before, the only one on the heading; a
// redrawn list gives it back to the same control; the page's own choice wins, and a click on nothing gives the place up;
// refuse() marks, describes and focuses a field until it is changed; say() is heard inside an open dialog. Skipped
// without Firefox.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { firefox } = require('../testBrowser');

const ASSET = (f) => fs.readFileSync(path.join(__dirname, '..', 'assets', f));
const row = (n) => `<li id="r${n}"><a href="#x">Pat ${n}</a> <button type="button" data-remove id="b${n}">Remove</button></li>`;
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>a</title><link rel="stylesheet" href="/chrome.css"><script src="/access.js" defer></script></head>
<body><main id="main" tabindex="-1"><h1>Page</h1><section><h2 id="h">People</h2><ul id="list">${[1, 2, 3].map(row).join('')}</ul></section>
<form><label for="email">Email</label><input id="email" aria-describedby="hint"><span id="hint">Yours</span><button type="button" id="save">Save</button><p id="msg" role="status"></p></form>
<dialog id="d"><button type="button" id="in">In</button></dialog></main></body></html>`;
const server = http.createServer((req, res) => {
  const files = { '/chrome.css': 'text/css', '/access.js': 'text/javascript' };
  if (files[req.url]) { res.writeHead(200, { 'content-type': files[req.url] }); res.end(ASSET(req.url.slice(1))); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(PAGE);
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
const settle = (ms = 200) => new Promise((r) => setTimeout(r, ms));
const page = async () => { const t = await ff.tab(); await t.go(base + '/'); return t; };
const focus = (t) => t.eval('document.activeElement.id || document.activeElement.tagName');
const browserTest = (name, fn) => test(name, async (t) => {
  if (!ff) { t.skip('no Firefox'); return; }
  const tab = await page();
  try { await fn(tab); } finally { await tab.close(); }
});

browserTest('a button turned off while it saves has the focus again', async (t) => {
  await t.eval('(() => { const b = document.getElementById("save"); b.focus(); b.disabled = true; setTimeout(() => { b.disabled = false; }, 300); })()');
  await settle(700);
  assert.equal(await focus(t), 'save');
});

browserTest('a removed row leaves the focus on the row beside it, then on the heading', async (t) => {
  const drop = async (n) => { await t.eval(`(() => { document.getElementById("b${n}").focus(); document.getElementById("r${n}").remove(); })()`); await settle(); return focus(t); };
  assert.equal(await drop(2), 'b3', 'the next row\'s Remove, not its link');
  assert.equal(await drop(3), 'b1', 'the last row leaves it on the one before');
  assert.equal(await drop(1), 'h', 'the only row on the heading');
});

browserTest('a redrawn or hidden control gives the focus to what stands in its place', async (t) => {
  await t.eval('(() => { document.getElementById("b2").focus(); const l = document.getElementById("list"); l.innerHTML = l.innerHTML; })()');
  await settle();
  assert.equal(await focus(t), 'b2');
  await t.eval('(() => { document.getElementById("b2").focus(); const l = document.getElementById("list"); l.innerHTML = l.innerHTML.replace("b2", "b9"); })()');
  await settle();
  assert.equal(await focus(t), 'b9', 'the same place in the list, under another id');
  await t.eval('document.getElementById("b9").id = "b2"');
  await t.eval('(() => { document.getElementById("b2").focus(); document.getElementById("r2").hidden = true; })()');
  await settle();
  assert.equal(await focus(t), 'b3');
});

browserTest('the page\'s own choice and a click on nothing stand', async (t) => {
  await t.eval('(() => { document.getElementById("b1").focus(); document.getElementById("r1").remove(); setTimeout(() => document.getElementById("email").focus(), 20); })()');
  await settle();
  assert.equal(await focus(t), 'email');
  await t.eval('(() => { document.getElementById("b2").focus(); document.querySelector("h1").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); document.activeElement.blur(); document.getElementById("r2").remove(); })()');
  await settle();
  assert.equal(await focus(t), 'BODY');
});

browserTest('a field that let go of the focus itself is not given it back', async (t) => {
  await t.eval('(() => { document.getElementById("email").focus(); document.activeElement.blur(); })()');
  await settle();
  await t.eval('document.getElementById("list").append(document.createElement("li"))');
  await settle();
  assert.equal(await focus(t), 'BODY');
});

browserTest('a row moved in its list keeps the focus', async (t) => {
  await t.eval('(() => { document.getElementById("b1").focus(); document.getElementById("list").append(document.getElementById("r1")); })()');
  await settle();
  assert.equal(await focus(t), 'b1');
});

browserTest('a refused field is marked, described and focused until it is changed', async (t) => {
  const field = () => t.eval('(() => { const e = document.getElementById("email"); return [e.getAttribute("aria-invalid"), e.getAttribute("aria-describedby"), document.activeElement === e]; })()');
  await t.eval('(() => { const m = document.getElementById("msg"); m.textContent = "Enter an email address."; for (let i = 0; i < 2; i++) { GateIronAccess.refuse(document.getElementById("email"), m); } })()');
  assert.deepEqual(await field(), ['true', 'hint msg', true]);
  await t.keys('a');
  assert.deepEqual(await field(), [null, 'hint', true]);
});

browserTest('what is said is a status, inside a dialog that is open', async (t) => {
  const said = () => t.eval('(() => { const v = document.querySelector(".gi-sr-only[role=status]"); return [v.textContent, !!v.closest("dialog")]; })()');
  assert.deepEqual(await said(), ['', false], 'there from the start');
  await t.eval('GateIronAccess.say("Copied")');
  await settle();
  assert.deepEqual(await said(), ['Copied', false]);
  await t.eval('(() => { document.getElementById("d").showModal(); GateIronAccess.say("Added"); })()');
  await settle();
  assert.deepEqual(await said(), ['Added', true]);
});
