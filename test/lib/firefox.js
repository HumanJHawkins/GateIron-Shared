'use strict';
// Headless Firefox (../../testing.js) over WebDriver BiDi with Node's own WebSocket: no dependency and no browser download.
// Resolves to null where Firefox is not installed, and the test skips. (NotUserError's test/browser.mjs is the fuller
// driver.)
const { launch } = require('../../testing');

async function firefox() {
  const browser = await launch('firefox');
  if (!browser) { return null; }
  const ws = new WebSocket(`${browser.url}/session`);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id == null || !waiting.has(msg.id)) { return; }
    const { resolve, reject } = waiting.get(msg.id);
    waiting.delete(msg.id);
    if (msg.type === 'error') { reject(new Error(`${msg.error}: ${msg.message}`)); } else { resolve(msg.result); }
  };
  let closing = false;
  const away = () => new Error('Firefox went away');
  ws.onclose = () => { if (!closing) { waiting.forEach((w) => w.reject(away())); waiting.clear(); } };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    if (ws.readyState !== WebSocket.OPEN) { reject(away()); return; }
    const n = ++id;
    waiting.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send('session.new', { capabilities: {} });
  const tab = async () => {
    const { context } = await send('browsingContext.create', { type: 'tab' });
    return {
      context,
      /** The value of an expression in the page, through JSON. */
      eval: async (expression) => {
        const r = await send('script.evaluate', { target: { context }, awaitPromise: true,
          expression: `(async () => JSON.stringify(await (async () => (${expression}))() ?? null))()` });
        if (r.type === 'exception') { throw new Error(`in the page: ${r.exceptionDetails.text}`); }
        return r.result.type === 'string' ? JSON.parse(r.result.value) : undefined;
      },
      go: (to) => send('browsingContext.navigate', { context, url: to, wait: 'complete' }),
      reload: () => send('browsingContext.reload', { context, wait: 'complete' }),
      back: () => send('browsingContext.traverseHistory', { context, delta: -1 }),
      close: () => send('browsingContext.close', { context }),
      /** Presses each key in turn ("\uE015" is ArrowDown). */
      keys: (...ks) => send('input.performActions', { context, actions: [{ type: 'key', id: 'keys',
        actions: ks.flatMap((k) => [{ type: 'keyDown', value: k }, { type: 'keyUp', value: k }]) }] }),
    };
  };
  return {
    tab,
    /** Any other BiDi command, e.g. send('browsingContext.setViewport', { context, viewport: { width, height } }). */
    send,
    /** Runs a function at the start of every page from now on, ahead of the page's own scripts. */
    preload: (fn) => send('script.addPreloadScript', { functionDeclaration: fn.toString() }),
    close: async () => {
      closing = true;
      try { await Promise.race([send('session.end'), new Promise((r) => setTimeout(r, 2000))]); } catch { /* already going */ }
      await browser.close();
    },
  };
}

module.exports = { firefox };
