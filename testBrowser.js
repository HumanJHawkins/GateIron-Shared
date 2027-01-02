'use strict';
// Driving the browser testing.js starts, with Node's own WebSocket and nothing to install (docs/testing.md): connect() is the
// wire to either kind, and firefox() a page's driver over it.
const fs = require('node:fs');
const { launch } = require('./testing');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Keys for keys() and type(), as WebDriver names them. */
const KEY = Object.freeze({ shift: '\uE008', ctrl: '\uE009', alt: '\uE00A', meta: '\uE03D', enter: '\uE007', escape: '\uE00C', tab: '\uE004', backspace: '\uE003',
  home: '\uE011', end: '\uE010', left: '\uE012', up: '\uE013', right: '\uE014', down: '\uE015' });

/** @typedef {{ send: (method: string, params?: object) => Promise<any>, on: (event: string, fn: (params: any) => void) => () => void, close: () => Promise<void> }} Wire */
/**
 * A browser and the wire to it, null where it is not installed: Firefox speaks WebDriver BiDi, and Chromium its first page's DevTools
 * protocol. send() answers a command's result and rejects with the browser's error, or once the browser or that page is gone, so
 * nothing waits on it; on() hears an event until the function it answers is called.
 * @param {'firefox' | 'chromium'} kind @param {Parameters<typeof launch>[1]} [opts] @returns {Promise<Wire | null>}
 */
async function connect(kind, opts) {
  const browser = await launch(kind, opts);
  if (!browser) { return null; }
  const ws = new WebSocket(browser.url + (kind === 'firefox' ? '/session' : ''));
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  let lost = '';
  const waiting = new Map();
  /** @type {Map<string, Set<(params: any) => void>>} */
  const heard = new Map();
  const lose = (why) => { lost ||= why; waiting.forEach((w) => w.reject(new Error(lost))); waiting.clear(); };
  ws.onclose = () => lose(kind + ' went away');
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method) {
      // Over its memory limit Chromium ends the page, not itself.
      if (m.method === 'Inspector.targetCrashed') { lose('the page crashed'); }
      heard.get(m.method)?.forEach((fn) => fn(m.params));
      return;
    }
    const w = waiting.get(m.id);
    if (!w) { return; }
    waiting.delete(m.id);
    // BiDi: { type: 'error', error: 'its name', message }; DevTools: { error: { code, message } }.
    if (m.error) { w.reject(new Error(w.method + ': ' + (m.error.message ?? m.error + ': ' + m.message))); } else { w.resolve(m.result); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    if (lost) { reject(new Error(lost)); return; }
    waiting.set(++id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send(...(kind === 'firefox' ? /** @type {const} */ (['session.new', { capabilities: {} }]) : /** @type {const} */ (['Inspector.enable'])));
  return {
    send,
    on(event, fn) {
      if (!heard.has(event)) { heard.set(event, new Set()); }
      heard.get(event).add(fn);
      return () => { heard.get(event).delete(fn); };
    },
    async close() {
      if (kind === 'firefox' && !lost) { await Promise.race([send('session.end').catch(() => {}), wait(2000)]); }
      waiting.clear();
      ws.close();
      await browser.close();
    },
  };
}

/**
 * Headless Firefox with a tab open, null where it is not installed. What it answers drives that tab; tab() opens another.
 * @param {Parameters<typeof launch>[1]} [opts]
 */
async function firefox(opts = {}) {
  const wire = await connect('firefox', opts);
  if (!wire) { return null; }
  const { send, on } = wire;
  await send('session.subscribe', { events: ['log.entryAdded', 'browsingContext.load'] });
  /** @type {string[]} */
  const errors = [];
  on('log.entryAdded', (p) => { if (p.level === 'error') { errors.push(p.text); } });
  // With javascript.enabled off no promise in the page ever settles, so eval reads the value as it is.
  const scripted = opts.prefs?.['javascript.enabled'] !== false;
  // The tab in front, which alone takes key presses; null once one closes and Firefox chose another.
  let front = null;

  function pageIn(context) {
    /** @type {{ width: number, height: number } | null} what size() set, which shot() puts back */
    let sized = null;
    const setViewport = (viewport, more) => send('browsingContext.setViewport', { context, viewport, ...more });
    /** The value of an expression in the page, a promise awaited, through JSON: end one that finds an element in `!= null` or a property.
     * @param {string} expression @returns {Promise<any>} */
    const evaluate = async (expression) => {
      const r = await send('script.evaluate', { target: { context }, awaitPromise: scripted, expression: scripted
        ? `(async () => JSON.stringify(await (async () => (${expression}))() ?? null))()` : `JSON.stringify((${expression}) ?? null)` });
      if (r.type === 'exception') { throw new Error('in the page: ' + r.exceptionDetails.text); }
      return r.result.type === 'string' ? JSON.parse(r.result.value) : undefined;
    };
    const act = (type, id, actions, more) => send('input.performActions', { context, actions: [{ type, id, actions, ...more }] });
    const press = async (actions) => {
      if (front !== context) { await send('browsingContext.activate', { context }); front = context; }
      return act('key', 'keys', actions);
    };
    const down = (value) => ({ type: 'keyDown', value });
    const up = (value) => ({ type: 'keyUp', value });
    /** @param {object[]} steps like { type: 'pointerMove', x, y } */
    const mouse = (steps) => act('pointer', 'mouse', steps, { parameters: { pointerType: 'mouse' } });
    return {
      context,
      eval: evaluate,
      /** Resolves once the expression is truthy in the page, a page between loads counting as false; throws `never: <what>` after `ms`.
       * @param {string} expression @param {string} [what] @param {number} [ms] */
      async until(expression, what = expression, ms = 30000) {
        for (const end = Date.now() + ms; Date.now() < end; await wait(50)) { if (await evaluate(expression).catch(() => false)) { return; } }
        throw new Error('never: ' + what);
      },
      /** Resolves at this tab's next page load: take it before what navigates, and await it after. @param {number} [ms] @returns {Promise<void>} */
      loaded: (ms = 30000) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => { off(); reject(new Error('no page loaded')); }, ms);
        const off = on('browsingContext.load', (p) => { if (p.context === context) { clearTimeout(timer); off(); resolve(); } });
      }),
      /** @param {string} url */
      go: (url) => send('browsingContext.navigate', { context, url, wait: 'complete' }),
      reload: () => send('browsingContext.reload', { context, wait: 'complete' }),
      back: () => send('browsingContext.traverseHistory', { context, delta: -1 }),
      /** @param {string} name @param {string} value @param {string} domain @param {{ path?: string, secure?: boolean }} [o] */
      cookie: (name, value, domain, { path = '/', secure = false } = {}) => send('storage.setCookie', { cookie: { name, value: { type: 'string', value }, domain, path, secure } }),
      /** Presses each character, or KEY, in turn. @param {string} text */
      type: (text) => press([...text].flatMap((k) => [down(k), up(k)])),
      /** Presses keys held together: keys(KEY.ctrl, 'b'). @param {...string} held */
      keys: (...held) => press([...held.map(down), ...held.toReversed().map(up)]),
      mouse,
      /** Presses the left button at the middle of the first element the selector finds, scrolled into view. @param {string} selector */
      async click(selector) {
        const at = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
          el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect();
          return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
        if (!at) { throw new Error('click: nothing matches ' + selector); }
        await mouse([{ type: 'pointerMove', ...at }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }]);
      },
      /** The window's size; `scale`, device pixels to a CSS pixel. @param {number} width @param {number} [height] @param {{ scale?: number }} [o] */
      size(width, height = 900, { scale } = {}) {
        sized = { width, height };
        return setViewport(sized, scale ? { devicePixelRatio: scale } : {});
      },
      /** A PNG of the whole page, or with `viewport` of the window alone, at `width`, or size()'s, or 1280.
       * @param {string} file @param {number} [width] @param {{ viewport?: boolean }} [o] */
      async shot(file, width, { viewport = false } = {}) {
        const was = sized;
        const want = { width: width ?? was?.width ?? 1280, height: was?.height ?? 900 };
        const changed = want.width !== was?.width;
        if (changed) { await setViewport(want); }
        try {
          const { data } = await send('browsingContext.captureScreenshot', { context, origin: viewport ? 'viewport' : 'document' });
          fs.writeFileSync(file, Buffer.from(data, 'base64'));
        } finally { if (changed) { await setViewport(was); } }
      },
      /** What the pages of every tab threw, a request cut off by leaving its page aside. */
      errors: () => errors.filter((x) => !/^AbortError: The operation was aborted\.\s*$/.test(x)),
      /** Another tab, in front, sharing cookies and storage. Its close() closes it alone, and with `promptUnload` runs beforeunload. */
      async tab() {
        const other = pageIn((await send('browsingContext.create', { type: 'tab' })).context);
        front = other.context;
        return { ...other, async close({ promptUnload = false } = {}) {
          await send('browsingContext.close', { context: other.context, promptUnload });
          front = null;
        } };
      },
    };
  }
  // A tab of our own: the window Firefox opens with can be a privileged page that refuses commands.
  const { context } = await send('browsingContext.create', { type: 'tab' });
  front = context;
  return {
    ...pageIn(context),
    send,
    on,
    /** Runs a function at the start of every page from now on, in every tab, ahead of the page's own scripts. @param {Function | string} fn */
    preload: (fn) => send('script.addPreloadScript', { functionDeclaration: fn.toString() }),
    close: wire.close,
  };
}

module.exports = { connect, firefox, KEY };
