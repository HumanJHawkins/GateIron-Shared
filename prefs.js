'use strict';
// A PERSON'S GATEIRON PREFERENCES FOR A SITE, through GateIron's HTTP API (GateIron.com docs/shared/ORGS-AND-PREFERENCES.md,
// "Preferences for Sites" and "The Change Feed"). Answers are cached in a key-value store the site hands over (in
// memory without one) and served from it while GateIron is unreachable. The change feed marks cached answers stale:
// a person's own change or membership marks theirs, an organization's default or lock moves the epoch, and an answer
// fetched before the epoch is revalidated (If-None-Match) on its next read. A change set while GateIron is
// unreachable is kept with when it was made, answered by get(), and sent on the next contact with GateIron, which
// keeps whichever change of a key was made later (GN-3238). Node's built-ins only.
//
// sync.js builds its preferences on prefsCache with a store over its gi_pref_cache and gi_sync_state tables, feeding
// it the events it reads, so both share this one cache and feed rule.

const PAGE = 500;
const POLL_MS = 60 * 1000;
const MAX_AGE_MS = 10 * 60 * 1000;
const REGISTRY_MAX_AGE_MS = 3600 * 1000;
const REFRESH_PER_POLL = 50;
const FEED_TIMEOUT_MS = 15000;
const PREFS_TIMEOUT_MS = 3000;
// Past every seq GateIron issues, so the feed answers 410 with the top of the feed as `next`.
const HEAD = '999999999999999999';

/**
 * The site's key-value store. Values are JSON. `stale` is optional: the people with an entry marked stale, oldest
 * first, which a poll refreshes beside the ones the feed marked in this process.
 * @typedef {{ get: (key: string) => Promise<any>, set: (key: string, value: any) => Promise<void>,
 *   stale?: (limit: number) => Promise<string[]> }} PrefsStore
 */
/** @typedef {{ value: any, source: string, lockedBy: { orgId: string, name: string } | null }} PrefValue */
/** @typedef {{ version: number | string | null, ns: string, values: Record<string, PrefValue>, sub?: string, org?: string | null, pending?: boolean, unknown?: boolean }} PrefsAnswer */
/** @typedef {{ set?: Record<string, any>, reset?: string[], here?: boolean }} PrefsChanges */
/** @typedef {{ seq: number, topic: string, op: string, id: string, rootId?: string | null, userId?: string | null, ns?: string | null, payload?: any }} FeedEvent */

/** @returns {PrefsStore} */
function memoryStore() {
  const m = new Map();
  return {
    async get(key) { return m.has(key) ? JSON.parse(m.get(key)) : null; },
    async set(key, value) { if (value == null) { m.delete(key); } else { m.set(key, JSON.stringify(value)); } },
  };
}

/**
 * GateIron's API with the site's client credentials. Answers { status, etag, body } for any status; throws only when
 * GateIron is unreachable.
 * @param {{ gateiron: string, clientId: string, clientSecret: string, fetch?: typeof fetch }} opts
 */
function client(opts) {
  const base = String(opts.gateiron).replace(/\/+$/, '');
  const f = opts.fetch || globalThis.fetch;
  const auth = 'Basic ' + Buffer.from(encodeURIComponent(opts.clientId) + ':' + encodeURIComponent(opts.clientSecret)).toString('base64');
  /** @param {string} method @param {string} path @param {{ headers?: Record<string, string>, body?: any, timeout?: number }} [o] */
  return async function call(method, path, { headers, body, timeout = FEED_TIMEOUT_MS } = {}) {
    /** @type {Record<string, string>} */
    const h = Object.assign({ authorization: auth, accept: 'application/json' }, headers || {});
    if (body !== undefined) { h['content-type'] = 'application/json'; }
    let r; let text;
    try {
      r = await f(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
      text = await r.text();
    } catch (e) {
      throw Object.assign(new Error('GateIron is unreachable: ' + (e && e.message)), { unreachable: true, cause: e });
    }
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
    return { status: r.status, etag: r.headers.get('etag'), body: json };
  };
}
/** @param {string} what @param {{ status: number, body: any }} r */
const fail = (what, r) => Object.assign(new Error('GateIron ' + what + ': ' + r.status + (r.body && r.body.error ? ' ' + r.body.error : '')),
  { status: r.status, body: r.body });

/**
 * Runs `read` now and every `pollMs`, one at a time; a call during one runs another after it.
 * @param {() => Promise<void>} read @param {number} pollMs @param {(msg: string) => void} log @param {string} label
 */
function poller(read, pollMs, log, label) {
  /** @type {Promise<void> | null} */
  let running = null; let again = false;
  /** @returns {Promise<void>} */
  function poll() {
    if (running) { again = true; return running; }
    running = (async () => {
      try {
        do { again = false; await read(); } while (again);
      } finally { running = null; }
    })();
    return running;
  }
  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null;
  const tick = () => { poll().catch((e) => log(label + ': ' + e.message)); };
  function start() {
    if (timer) { return; }
    timer = setInterval(tick, pollMs);
    if (timer.unref) { timer.unref(); }
    tick();
  }
  async function stop() {
    if (timer) { clearInterval(timer); }
    timer = null;
    if (running) { await running.catch(() => {}); }
  }
  /** Express-compatible: answers 204 and reads the feed. @param {any} req @param {any} res */
  function pingHandler(req, res) {
    tick();
    if (typeof res.status === 'function') { res.status(204).end(); } else { res.statusCode = 204; res.end(); }
  }
  return { poll, start, stop, pingHandler };
}

/**
 * The cache and its rules, without the feed reader: the caller feeds it events (`note`) and resyncs (`bump`).
 * @param {{ call: ReturnType<typeof client>, ns: string, store: PrefsStore }} o
 */
function prefsCache({ call, ns, store }) {
  /** People the feed marked stale since the last refresh. */
  const marked = new Set();
  const personKey = (/** @type {string} */ sub) => 'p:' + sub;

  // REGISTRY: kept in memory for an hour and in the store for an outage across restarts.
  /** @type {{ at: number, etag: string | null, body: any } | null} */
  let registry = null;
  async function registryBody() {
    if (registry && Date.now() - registry.at < REGISTRY_MAX_AGE_MS) { return registry.body; }
    if (!registry) {
      const stored = await store.get('registry');
      if (stored) { registry = { at: 0, etag: stored.etag, body: stored.body }; }
    }
    try {
      const r = await call('GET', '/prefs/v1/registry', { headers: registry && registry.etag ? { 'if-none-match': registry.etag } : {}, timeout: PREFS_TIMEOUT_MS });
      if (r.status === 304 && registry) { registry.at = Date.now(); } else if (r.status === 200 && r.body) {
        registry = { at: Date.now(), etag: r.etag, body: r.body };
        await store.set('registry', { etag: r.etag, body: r.body });
      }
    } catch (e) { /* unreachable: the stored copy serves */ }
    return registry ? registry.body : null;
  }
  /** The registry's defaults for ui and this product's keys, shaped as GateIron's answer for a person. @returns {Promise<PrefsAnswer>} */
  async function defaults() {
    const body = await registryBody();
    const keys = !body ? [] : Array.isArray(body) ? body : Array.isArray(body.keys) ? body.keys
      : Array.isArray(body.products) ? body.products.flatMap((/** @type {any} */ p) => (p.keys || []).map((/** @type {any} */ k) => Object.assign({ ns: p.ns }, k))) : [];
    /** @type {Record<string, PrefValue>} */
    const values = {};
    for (const k of keys) {
      const kns = k.ns || String(k.key).split('.')[0];
      if (kns === 'ui' || kns === ns) { values[k.key] = { value: k.default, source: 'default', lockedBy: null }; }
    }
    return { version: null, ns, values };
  }

  // ENTRIES: 'p:<sub>' holds { <org or ''>: { etag, body, fetchedAt, stale } }.
  /** @param {string} sub @param {(entries: Record<string, any>) => boolean | void} fn  changes the entries; false leaves them unwritten */
  async function change(sub, fn) {
    const entries = (await store.get(personKey(sub))) || {};
    if (fn(entries) === false) { return; }
    await store.set(personKey(sub), entries);
  }
  const markStale = (/** @type {string} */ sub) => change(sub, (entries) => {
    const orgs = Object.keys(entries);
    if (!orgs.length) { return false; }
    for (const org of orgs) { entries[org].stale = true; }
    marked.add(sub);
  });
  const subjectPath = (/** @type {string} */ sub, /** @type {string} */ org) => '/prefs/v1/subjects/user/' + encodeURIComponent(sub) + '?ns=' + encodeURIComponent(ns) + (org ? '&org=' + encodeURIComponent(org) : '');

  // Asks GateIron, revalidating `entry`. Answers the body, or null for a person GateIron will not answer for (404 or
  // 403), whose entry goes. An entry's time is when its request was sent, so an epoch moved meanwhile still covers it.
  /** @param {string} sub @param {string} org @param {any} entry @returns {Promise<PrefsAnswer | null>} */
  async function fetchPrefs(sub, org, entry) {
    const sent = Date.now();
    const r = await call('GET', subjectPath(sub, org), { headers: entry && entry.etag ? { 'if-none-match': entry.etag } : {}, timeout: PREFS_TIMEOUT_MS });
    if (r.status === 304 && entry) {
      await change(sub, (entries) => { entries[org] = Object.assign({}, entry, { stale: false, fetchedAt: sent }); });
      return entry.body;
    }
    if (r.status === 200 && r.body) {
      const etag = r.etag || (r.body.version != null ? String(r.body.version) : null);
      await change(sub, (entries) => { entries[org] = { etag, body: r.body, fetchedAt: sent, stale: false }; });
      return r.body;
    }
    if (r.status === 404 || r.status === 403) {
      await change(sub, (entries) => { if (!(org in entries)) { return false; } delete entries[org]; });
      return null;
    }
    throw fail('prefs', r);
  }

  // PENDING: changes set while GateIron was unreachable. 'q:<sub>' holds { <org or ''>: { <id>: { op, key, value, here,
  // at } } }, one per key (a later change of it replaces an earlier); 'pending' lists the people holding any.
  const pendingKey = (/** @type {string} */ sub) => 'q:' + sub;
  /** GateIron down, failing or refusing the site itself, as against refusing the change. @param {any} e */
  const unreachable = (e) => !!e && (e.unreachable === true || e.status >= 500 || e.status === 429 || e.status === 401);
  // Kept changes stay unsent on these: an outage, or a version that kept moving under them.
  const keepFor = (/** @type {any} */ e) => unreachable(e) || (!!e && e.status === 412);
  // Every change to the kept changes and the 'pending' list runs one at a time, so a read and its write never
  // straddle another's.
  let turn = Promise.resolve();
  /** @template T @param {() => Promise<T>} fn @returns {Promise<T>} */
  const inTurn = (fn) => { const p = turn.then(fn); turn = p.then(() => {}, () => {}); return p; };
  /** @param {string} sub @param {string} org @param {PrefsChanges} changes */
  const queue = (sub, org, changes) => inTurn(async () => {
    const at = new Date().toISOString();
    const all = (await store.get(pendingKey(sub))) || {};
    const mine = all[org] || (all[org] = {});
    const here = !!changes.here;
    const id = (/** @type {string} */ key) => (here ? 'h:' : '') + key;
    for (const [key, value] of Object.entries(changes.set || {})) { mine[id(key)] = { op: 'set', key, value, here, at }; }
    for (const key of changes.reset || []) { mine[id(key)] = { op: 'reset', key, here, at }; }
    await store.set(pendingKey(sub), all);
    const subs = (await store.get('pending')) || [];
    if (!subs.includes(sub)) { subs.push(sub); await store.set('pending', subs); }
  });
  // Takes one sent (or refused) change off, unless a later change of the key replaced it meanwhile.
  /** @param {string} sub @param {string} org @param {string} id @param {string} at */
  const unqueue = (sub, org, id, at) => inTurn(async () => {
    const all = (await store.get(pendingKey(sub))) || {};
    if (all[org] && all[org][id] && all[org][id].at === at) { delete all[org][id]; }
    if (all[org] && !Object.keys(all[org]).length) { delete all[org]; }
    const empty = !Object.keys(all).length;
    await store.set(pendingKey(sub), empty ? null : all);
    if (empty) {
      const subs = (await store.get('pending')) || [];
      if (subs.includes(sub)) { await store.set('pending', subs.filter((/** @type {string} */ x) => x !== sub)); }
    }
  });
  /** The answer with the person's unsent changes over it; a locked key keeps its lock. @param {string} sub @param {string} org @param {PrefsAnswer} body */
  async function withPending(sub, org, body) {
    const q = ((await store.get(pendingKey(sub))) || {})[org];
    if (!q || !Object.keys(q).length) { return body; }
    const values = Object.assign({}, body.values);
    const defs = (await defaults()).values;
    // Only what GateIron will answer once the change is sent: a lock, an age limit, or a site's own value under an
    // all-sites change keep what they show, and a reset shows the default only where no organization sets one.
    for (const p of Object.values(q)) {
      const cur = values[p.key];
      if (cur && (cur.source === 'enforced' || cur.source === 'age' || (!p.here && cur.source === 'yours-here'))) { continue; }
      if (p.op === 'set') { values[p.key] = { value: p.value, source: p.here ? 'yours-here' : 'yours', lockedBy: null }; } else if (!p.here && !org && defs[p.key]) {
        values[p.key] = { value: defs[p.key].value, source: 'default', lockedBy: null };
      }
    }
    return Object.assign({}, body, { values, pending: true });
  }
  // One change to GateIron, with when it was made, against the version just read; a version moved meanwhile is read
  // again once, then throws 412. Throws as call() and fail() do, and 404 for a person GateIron no longer answers for.
  /** @param {string} sub @param {string} org @param {any} p */
  async function sendOne(sub, org, p) {
    const body = p.op === 'set' ? { set: { [p.key]: p.value }, here: p.here, at: p.at } : { reset: [p.key], here: p.here, at: p.at };
    for (let i = 0; i < 2; i++) {
      await fetchPrefs(sub, org, null);
      const entry = ((await store.get(personKey(sub))) || {})[org];
      if (!entry || !entry.etag) { throw Object.assign(new Error('GateIron prefs: no version to write against for ' + sub), { status: 404 }); }
      const r = await call('PATCH', subjectPath(sub, org), { headers: { 'if-match': entry.etag }, body, timeout: PREFS_TIMEOUT_MS * 2 });
      if (r.status === 200 || r.status === 204) { return; }
      if (r.status !== 412) { throw fail('prefs write', r); }
    }
    throw Object.assign(new Error('GateIron prefs: the version kept moving for ' + sub), { status: 412 });
  }
  /**
   * Sends a person's unsent changes, oldest first. One GateIron refuses (locked since, no longer a key, a person it no
   * longer answers for) is dropped; an outage, or a version that kept moving, stops and keeps the rest. A change kept
   * while this runs stays for the next. @param {string} sub
   */
  async function flush(sub) {
    const all = (await store.get(pendingKey(sub))) || {};
    const list = Object.entries(all).flatMap(([org, m]) => Object.entries(m).map(([id, p]) => ({ org, id, p })))
      .sort((a, b) => String(a.p.at).localeCompare(String(b.p.at)));
    try {
      for (const { org, id, p } of list) {
        try { await sendOne(sub, org, p); } catch (e) { if (keepFor(e)) { throw e; } }
        await unqueue(sub, org, id, p.at);
      }
    } finally {
      if (list.length) { await markStale(sub); }
    }
  }
  /** Every person's unsent changes, at a poll; stops while GateIron is unreachable. */
  async function flushAll() {
    for (const sub of (await store.get('pending')) || []) {
      try { await flush(sub); } catch (e) { if (unreachable(e)) { return; } }
    }
  }

  async function epoch() { return Number(await store.get('epoch')) || 0; }
  // Returns once the clock has passed the new epoch, so a request sent afterwards counts as after it.
  async function bump() {
    const at = Date.now();
    await store.set('epoch', at);
    while (Date.now() <= at) { await new Promise((r) => setTimeout(r, 1)); }
  }

  /** Applies a page of feed events. @param {FeedEvent[]} events */
  async function note(events) {
    const subs = new Set();
    let orgWide = false;
    for (const ev of events || []) {
      if (ev.topic !== 'pref' && ev.topic !== 'membership') { continue; }
      const sub = ev.userId || (ev.payload && ev.payload.userId) || null;
      if (sub) { subs.add(String(sub)); } else if (ev.topic === 'pref') { orgWide = true; }
    }
    if (orgWide) { await bump(); }
    for (const sub of subs) { await markStale(sub); }
  }

  // A poll refreshes stale entries, a bounded number each time. An entry GateIron refuses goes; one it fails on stays
  // stale. GateIron unreachable, refusing the site's credentials (401) or asking it to slow down (429) ends the round.
  async function refresh() {
    const subs = [...new Set([...marked, ...(store.stale ? await store.stale(REFRESH_PER_POLL) : [])])].slice(0, REFRESH_PER_POLL);
    for (const sub of subs) {
      const entries = (await store.get(personKey(sub))) || {};
      for (const [org, entry] of Object.entries(entries)) {
        if (!entry.stale) { continue; }
        try { await fetchPrefs(sub, org, entry); } catch (e) {
          const status = /** @type {any} */ (e).status;
          if (status == null || status === 401 || status === 429) { return; }
          if (status >= 400 && status < 500) { await change(sub, (all) => { delete all[org]; }); }
        }
      }
      marked.delete(sub);
    }
  }

  const prefs = {
    /**
     * A person's resolved ui and product values in an organization (or none).
     * @param {string} sub @param {{ org?: string | null }} [o] @returns {Promise<PrefsAnswer>}
     */
    async get(sub, o = {}) {
      const org = o.org ? String(o.org) : '';
      const entry = ((await store.get(personKey(sub))) || {})[org] || null;
      if (entry && !entry.stale && entry.fetchedAt > (await epoch()) && Date.now() - entry.fetchedAt < MAX_AGE_MS) { return withPending(sub, org, entry.body); }
      let body;
      try {
        // A person GateIron does not answer for gets the defaults, marked unknown.
        body = (await fetchPrefs(sub, org, entry)) || Object.assign({}, await defaults(), { unknown: true });
      } catch (e) {
        body = entry ? entry.body : await defaults();
      }
      return withPending(sub, org, body);
    },
    /**
     * Written through to GateIron with If-Match. Throws with .status and .body ({ error, key }): 412 when the cached
     * version is stale, 409 when enforced, 403 for a key or choice the person is too young for, 400 when refused,
     * 404 for a person GateIron does not answer for.
     * While GateIron is unreachable the change is kept and sent later, and the answer (marked `pending: true`) has it.
     * @param {string} sub @param {PrefsChanges} changes @param {{ org?: string | null }} [o] @returns {Promise<PrefsAnswer>}
     */
    async set(sub, changes, o = {}) {
      const org = o.org ? String(o.org) : '';
      const current = async () => ((await store.get(personKey(sub))) || {})[org] || null;
      const offline = async () => {
        await queue(sub, org, changes || {});
        const entry = await current();
        return withPending(sub, org, entry ? entry.body : await defaults());
      };
      let r;
      try {
        // Changes kept from an outage go first, so this one is the later.
        const flushed = ((await store.get('pending')) || []).includes(sub);
        if (flushed) { try { await flush(sub); } catch (e) { if (keepFor(e)) { return offline(); } throw e; } }
        // After sending kept changes the version moved: read it again.
        let entry = flushed ? null : await current();
        if (!entry || !entry.etag) { await fetchPrefs(sub, org, entry); entry = await current(); }
        if (!entry || !entry.etag) { throw Object.assign(new Error('GateIron prefs: GateIron does not answer for ' + sub), { status: 404 }); }
        r = await call('PATCH', subjectPath(sub, org), { headers: { 'if-match': entry.etag }, body: changes || {}, timeout: PREFS_TIMEOUT_MS * 2 });
      } catch (e) {
        if (unreachable(e)) { return offline(); }
        throw e;
      }
      if (unreachable(r)) { return offline(); }
      if (r.status !== 200 && r.status !== 204) {
        if (r.status === 412) { await markStale(sub); }
        throw fail('prefs write', r);
      }
      await markStale(sub);
      return (await fetchPrefs(sub, org, null)) || defaults();
    },
  };

  return { prefs, note, bump, refresh, registryBody, flushAll };
}

/**
 * @param {{ gateiron: string, clientId: string, clientSecret: string, ns: string, store?: PrefsStore,
 *   fetch?: typeof fetch, pollMs?: number, pageSize?: number, log?: (msg: string) => void }} opts
 */
function createPrefs(opts) {
  for (const k of /** @type {const} */ (['gateiron', 'clientId', 'clientSecret', 'ns'])) { if (!opts || !opts[k]) { throw new Error('createPrefs: ' + k + ' is required'); } }
  const store = opts.store || memoryStore();
  for (const m of /** @type {const} */ (['get', 'set'])) { if (typeof store[m] !== 'function') { throw new Error('createPrefs: store.' + m + ' is required'); } }
  const call = client(opts);
  const cache = prefsCache({ call, ns: opts.ns, store });
  const pageSize = opts.pageSize || PAGE;

  // The feed from the stored cursor; with none, from the top (a 410 names it). A 410 moves the epoch, since changes
  // were missed.
  async function readFeed() {
    let cursor = await store.get('cursor');
    for (let guard = 0; guard < 10000; guard++) {
      const r = await call('GET', '/api/v1/changes?after=' + (cursor == null ? HEAD : Number(cursor)) + '&limit=' + pageSize);
      if (r.status === 410 && r.body && r.body.next != null) {
        await cache.bump();
        cursor = Number(r.body.next);
        await store.set('cursor', cursor);
        continue;
      }
      if (r.status !== 200 || !r.body) { throw fail('changes', r); }
      const events = r.body.events || [];
      await cache.note(events);
      cursor = Number(r.body.next);
      await store.set('cursor', cursor);
      if (events.length < pageSize) { break; }
    }
    await cache.flushAll();
    await cache.refresh();
    await cache.registryBody();
  }
  const run = poller(readFeed, opts.pollMs || POLL_MS, opts.log || ((m) => console.error(m)), 'gateiron prefs');
  return { start: run.start, stop: run.stop, poll: run.poll, pingHandler: run.pingHandler, prefs: cache.prefs };
}

module.exports = { createPrefs, memoryStore, prefsCache, client, fail, poller };
