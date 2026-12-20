'use strict';
// npm test. The two browser scripts, run as a page runs them.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const brand = require('..');
const source = (name) => fs.readFileSync(path.join(__dirname, '..', 'assets', name), 'utf8');

test('account.js in a page draws the chip the server draws', () => {
  const win = {};
  win.self = win;
  vm.runInNewContext(source('account.js'), win);
  const api = win.GateIronChrome;
  const account = { name: 'Ada <Lovelace>', email: 'ada@example.test', role: 'admin', avatarSrc: 'https://x.test/a"b.png',
    menu: [{ href: '/profile', label: 'Profile' }, { label: 'Sign out', button: 'sign-out' }] };
  const server = brand.topBar({ account });
  assert.ok(server.includes(api.accountHtml({ account })), 'the two sides differ');

  const slot = { innerHTML: null, get firstElementChild() { return this.innerHTML ? { html: this.innerHTML } : null; } };
  assert.equal(api.fillAccount(slot, { account }).html, api.accountHtml({ account }));
  assert.ok(slot.innerHTML.includes('Ada &lt;Lovelace&gt;') && slot.innerHTML.includes('a&quot;b.png'));
  api.fillAccount(slot, { signIn: { href: '/signin?returnTo=%2F' } });
  assert.equal(slot.innerHTML, '<a class="btn btn-secondary btn-small" href="/signin?returnTo=%2F">Sign in</a>');
  assert.equal(api.fillAccount(slot, {}), null);
});

test('fillAccount marks the page for an account under 13, and clears the mark for any other', () => {
  const attrs = new Set();
  const win = { document: { addEventListener: () => {}, documentElement: { toggleAttribute: (n, on) => { if (on) { attrs.add(n); } else { attrs.delete(n); } } } } };
  win.self = win;
  vm.runInNewContext(source('account.js'), win);
  const slot = { innerHTML: null, get firstElementChild() { return null; } };
  win.GateIronChrome.fillAccount(slot, { account: { name: 'Kid', under13: true } });
  assert.ok(attrs.has('data-gi-under13'));
  win.GateIronChrome.fillAccount(slot, { account: { name: 'Grown' } });
  assert.ok(!attrs.has('data-gi-under13'));
  win.GateIronChrome.fillAccount(slot, { account: { name: 'Kid', under13: true } });
  win.GateIronChrome.fillAccount(slot, { signIn: { href: '/signin' } });
  assert.ok(!attrs.has('data-gi-under13'), 'signed out is not under 13');
});

test('watchAccount reloads a page whose account signed out in another tab, and nothing else', async () => {
  const run = async (who, answer, base, onChange) => {
    const posted = []; const listeners = {}; let reloaded = 0; let asked = 0; let channel = null; let url = null;
    class BroadcastChannel { constructor() { channel = this; } postMessage(m) { posted.push(m); } }
    const win = {
      BroadcastChannel, setInterval: () => 0, location: { reload: () => { reloaded += 1; } },
      document: { visibilityState: 'visible', addEventListener: (t, f) => { listeners[t] = f; }, querySelector: (sel) => (base && sel === 'base[href]' ? {} : null) },
      addEventListener: (t, f) => { listeners[t] = f; },
      fetch: async (u) => { asked += 1; url = u; return answer; },
    };
    win.top = win; win.window = win; win.self = win;
    vm.runInNewContext(source('account.js') + ';window.GateIronChrome.watchAccount({ id: ' + JSON.stringify(who) + ', onChange: window.onChange });', Object.assign(win, { onChange }));
    if (channel && channel.onmessage) { channel.onmessage({ data: { who: 'someone-else' } }); }
    await new Promise((r) => setTimeout(r, 0));
    if (listeners.focus) { listeners.focus(); }
    await new Promise((r) => setTimeout(r, 0));
    return { posted, reloaded, asked, url };
  };
  const out = await run('a1', { status: 401, ok: false });
  assert.equal(JSON.stringify(out.posted), '[{"who":"a1"}]');
  assert.equal(out.reloaded, 1, 'a 401 reloads');
  assert.equal(out.asked, 1, 'the focus within 5 s of the last ask does not ask again');
  assert.equal(out.url, '/api/me', 'a page without a <base href> asks /api/me');
  assert.equal((await run('a1', { status: 401, ok: false }, true)).url, 'api/me', 'under a <base href> (the path) it asks relative, as the tab');
  assert.equal((await run('a1', { status: 200, ok: true, json: async () => ({ id: 'a1' }) })).reloaded, 0, 'still the same account: no reload');
  assert.equal((await run('a1', { status: 200, ok: true, json: async () => ({ id: 'b2' }) })).reloaded, 1, 'another account: reload');
  assert.equal((await run('a1', { status: 503, ok: false })).reloaded, 0, 'an error proves nothing');
  assert.equal((await run('7', { status: 200, ok: true, json: async () => ({ id: 7 }) })).reloaded, 0, 'a string id and a number id of the same account match');
  const changes = [];
  const handed = await run('a1', { status: 401, ok: false }, false, (me) => changes.push(me));
  assert.ok(handed.reloaded === 0 && JSON.stringify(changes) === '[null]', 'onChange is called with null in place of the reload');
  await run('a1', { status: 200, ok: true, json: async () => ({ id: 'b2' }) }, false, (me) => changes.push(me));
  assert.equal(changes[1].id, 'b2', 'and with the new account');
  const out2 = await run(null, { status: 401, ok: false });
  assert.ok(out2.posted.length === 1 && out2.asked === 0, 'a signed-out page tells the others and asks nothing');
});

// Just enough DOM for menu.js: a tree with closest, contains, focus and the selectors it asks for.
function fakePage() {
  const listeners = {};
  const doc = {
    activeElement: null,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    querySelectorAll(sel) {
      assert.equal(sel, 'details.gi-account[open]');
      return menu.open ? [menu] : [];
    },
  };
  function el(tag, cls, parent, extra) {
    const node = Object.assign({ tagName: tag.toUpperCase(), cls: cls || '', parent, hidden: false, children: [] }, extra);
    if (parent) parent.children.push(node);
    node.contains = (other) => { for (let n = other; n; n = n.parent) { if (n === node) return true; } return false; };
    node.closest = (sel) => {
      for (let n = node; n; n = n.parent) {
        if (sel === 'details.gi-account' && n.tagName === 'DETAILS' && /\bgi-account\b/.test(n.cls)) return n;
        if (sel === '[hidden]' && n.hidden) return n;
      }
      return null;
    };
    node.focus = () => { doc.activeElement = node; };
    node.querySelector = (sel) => { assert.equal(sel, 'summary'); return node.children.find((c) => c.tagName === 'SUMMARY'); };
    node.querySelectorAll = (sel) => {
      assert.equal(sel, '.gi-account-menu a[href], .gi-account-menu button:not([disabled])');
      const out = [];
      (function walk(n) { for (const c of n.children) { if (c.tagName === 'A' || c.tagName === 'BUTTON') out.push(c); walk(c); } })(node);
      return out;
    };
    return node;
  }
  const body = el('body');
  const outside = el('a', '', body);
  const menu = el('details', 'gi-account', body, { open: false });
  const summary = el('summary', '', menu);
  const list = el('div', 'gi-account-menu', menu);
  const profile = el('a', '', list);
  const reports = el('a', '', list, { hidden: true });
  const form = el('form', '', list);
  const signOut = el('button', '', form);
  const win = { document: doc };
  vm.runInNewContext(source('menu.js'), win);
  const fire = (type, target, extra) => {
    const e = Object.assign({ target, prevented: false, preventDefault() { this.prevented = true; } }, extra);
    for (const fn of listeners[type] || []) fn(e);
    return e;
  };
  return { doc, fire, menu, summary, profile, reports, signOut, outside };
}

test('menu.js: arrows open and move, Escape closes and returns focus', () => {
  const p = fakePage();
  p.summary.focus();
  assert.ok(p.fire('keydown', p.summary, { key: 'ArrowDown' }).prevented);
  assert.ok(p.menu.open);
  assert.equal(p.doc.activeElement, p.profile);
  p.fire('keydown', p.profile, { key: 'ArrowDown' });
  assert.equal(p.doc.activeElement, p.signOut, 'a hidden item is skipped');
  p.fire('keydown', p.signOut, { key: 'ArrowDown' });
  assert.equal(p.doc.activeElement, p.profile, 'the last item wraps to the first');
  p.fire('keydown', p.profile, { key: 'ArrowUp' });
  assert.equal(p.doc.activeElement, p.signOut);
  p.fire('keydown', p.signOut, { key: 'Home' });
  assert.equal(p.doc.activeElement, p.profile);
  p.fire('keydown', p.profile, { key: 'End' });
  assert.equal(p.doc.activeElement, p.signOut);
  assert.ok(!p.fire('keydown', p.signOut, { key: 'a' }).prevented, 'other keys are left alone');
  p.fire('keydown', p.signOut, { key: 'Escape' });
  assert.ok(!p.menu.open);
  assert.equal(p.doc.activeElement, p.summary);

  p.fire('keydown', p.summary, { key: 'ArrowUp' });
  assert.ok(p.menu.open);
  assert.equal(p.doc.activeElement, p.signOut, 'ArrowUp opens on the last item');
});

test('menu.js: a click outside or Tab leaving closes it; a click inside does not', () => {
  const p = fakePage();
  p.menu.open = true;
  p.fire('click', p.profile);
  assert.ok(p.menu.open);
  p.fire('click', p.outside);
  assert.ok(!p.menu.open);

  p.menu.open = true;
  p.fire('focusout', p.profile, { relatedTarget: p.signOut });
  assert.ok(p.menu.open);
  p.fire('focusout', p.signOut, { relatedTarget: p.outside });
  assert.ok(!p.menu.open);
  assert.notEqual(p.doc.activeElement, p.summary, 'leaving by Tab does not pull focus back');
});

test('forms.js: one email rule for the server and the page', () => {
  const { validEmail } = require('../assets/forms.js');
  for (const ok of ['a@b.co', 'first.last+tag@sub.example.org']) { assert.ok(validEmail(ok), ok); }
  for (const bad of ['', 'a@b', 'a@b.', 'a@.b', 'a b@c.de', 'a@b..c', '@b.co', 'x'.repeat(250) + '@b.co', null]) { assert.ok(!validEmail(bad), String(bad)); }
  const win = {};
  win.self = win;
  vm.runInNewContext(source('forms.js'), win);
  assert.equal(typeof win.GateIronForms.validEmail, 'function');
});

test('forms.js gates a form: submit waits for validity, a bad address is flagged and announced', () => {
  const { gate } = require('../assets/forms.js');
  const make = (tag) => {
    const n = { tag, attrs: {}, listeners: {}, textContent: '', disabled: false,
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; }, addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
      fire(t) { (this.listeners[t] || []).forEach((fn) => fn()); } };
    return n;
  };
  const button = make('button');
  const email = make('input');
  email.id = 'em'; email.value = '';
  let placed = null;
  email.setCustomValidity = (m) => { email.validity = m; };
  email.closest = () => ({ insertAdjacentElement: (where, el) => { placed = el; } });
  const form = make('form');
  form.ownerDocument = { createElement: make };
  form.querySelectorAll = (sel) => (sel.startsWith('button') ? [button] : [email]);
  form.checkValidity = () => email.value !== '' && !email.validity;
  gate(form);
  assert.equal(button.disabled, true, 'empty form: submit disabled');
  assert.equal(placed.getAttribute('aria-live'), 'polite', 'the error note is a live region from the start');
  email.value = 'not-an-address'; email.fire('input'); form.fire('input');
  assert.equal(button.disabled, true, 'a bad address keeps it disabled');
  email.fire('blur');
  assert.equal(email.getAttribute('aria-invalid'), 'true');
  assert.equal(placed.textContent, 'Enter a valid email address.');
  email.value = 'ada@example.test'; email.fire('input'); form.fire('input');
  assert.equal(button.disabled, false, 'a valid form enables it');
  assert.equal(placed.textContent, '', 'and clears the error');
});

test('forms.js data-busy: the pressed button says it is working, every submit is held, and back restores it', () => {
  const { busy } = require('../assets/forms.js');
  const make = (text) => ({ textContent: text, disabled: false, attrs: {},
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, removeAttribute(k) { delete this.attrs[k]; } });
  const send = make('Send Invoice'); send.setAttribute('data-busy-label', 'Sending…');
  const other = make('Pay Now');
  let onSubmit = null;
  const form = { attrs: {}, getAttribute() { return null; }, addEventListener(t, fn) { onSubmit = fn; }, querySelectorAll: () => [send, other] };
  const now = (fn) => fn();
  const reset = busy(form, now);
  onSubmit({ defaultPrevented: false, submitter: send });
  assert.equal(send.textContent, 'Sending…');
  assert.equal(send.getAttribute('aria-busy'), 'true');
  assert.ok(send.disabled && other.disabled, 'every submit button is held, so it is sent once');
  reset();
  assert.ok(send.textContent === 'Send Invoice' && !send.disabled && !other.disabled && send.getAttribute('aria-busy') === null, 'restored when the page comes back');

  const plain = make('Save');
  const form2 = { getAttribute() { return null; }, addEventListener(t, fn) { onSubmit = fn; }, querySelectorAll: () => [plain] };
  busy(form2, now);
  onSubmit({ defaultPrevented: false, submitter: null });
  assert.equal(plain.textContent, 'Processing…', 'without a label: Processing…');
  const scripted = make('Save');
  const form3 = { getAttribute() { return null; }, addEventListener(t, fn) { onSubmit = fn; }, querySelectorAll: () => [scripted] };
  busy(form3, now);
  onSubmit({ defaultPrevented: true, submitter: scripted });
  assert.ok(scripted.textContent === 'Save' && !scripted.disabled, 'a form sent by its own script is left alone');
});
