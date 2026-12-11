'use strict';
// A SITE'S COPY OF GATEIRON'S ORGANIZATIONS AND PREFERENCES (GateIron.com docs/ORGS-AND-PREFERENCES.md, "The Change
// Feed" and "The Site's Copy"). The gi_* tables in the site's own Postgres follow GateIron's change feed: events are
// applied in seq order with the cursor saved in the same transaction, a 410 or a first start rebuilds from snapshots,
// and a nightly reconciliation repairs drift. A person's preferences are cached per organization and served from the
// cache while GateIron is unreachable. Node's built-ins only; the site passes its own Postgres client.

const PAGE = 500;
const POLL_MS = 60 * 1000;
const RECONCILE_MS = 24 * 3600 * 1000;
const PREFS_MAX_AGE_MS = 10 * 60 * 1000;
const REGISTRY_MAX_AGE_MS = 3600 * 1000;
const REFRESH_PER_POLL = 50;
const FEED_TIMEOUT_MS = 15000;
const PREFS_TIMEOUT_MS = 3000;

// Each topic's table: its key columns, then the rest. Every row also has root_id, the root of its tree. A column
// is the payload's camelCase field in snake_case.
const TABLES = {
  org: { table: 'gi_org', key: ['id'],
    cols: { id: 'uuid', parent_id: 'uuid', kind: 'text', label: 'text', name: 'text', short_name: 'text', slug: 'text', time_zone: 'text',
      status: 'text', logo_url: 'text', external_refs: 'jsonb', version: 'bigint', create_date: 'timestamptz', update_date: 'timestamptz' } },
  org_domain: { table: 'gi_org_domain', key: ['root_id', 'domain'],
    cols: { domain: 'text', status: 'text', verified_at: 'timestamptz' } },
  membership: { table: 'gi_membership', key: ['org_id', 'user_id'],
    cols: { org_id: 'uuid', user_id: 'uuid', role: 'text', status: 'text', source: 'text', create_date: 'timestamptz', update_date: 'timestamptz' } },
  member_role: { table: 'gi_member_role', key: ['org_id', 'user_id', 'ns'],
    cols: { org_id: 'uuid', user_id: 'uuid', ns: 'text', role_key: 'text' } },
  class: { table: 'gi_class', key: ['id'],
    cols: { id: 'uuid', org_id: 'uuid', title: 'text', code: 'text', label: 'text', status: 'text', external_refs: 'jsonb', version: 'bigint',
      create_date: 'timestamptz', update_date: 'timestamptz' } },
  enrollment: { table: 'gi_enrollment', key: ['class_id', 'user_id'],
    cols: { class_id: 'uuid', user_id: 'uuid', role: 'text', is_primary: 'boolean', begin_date: 'date', end_date: 'date', create_date: 'timestamptz' } },
};
// The snapshot's list for each topic (GET /api/v1/orgs/:rootId).
const SNAPSHOT = { org: 'orgs', org_domain: 'domains', membership: 'memberships', member_role: 'memberRoles', class: 'classes', enrollment: 'enrollments' };
const INDEXED = { gi_membership: 'user_id', gi_enrollment: 'user_id', gi_member_role: 'user_id' };

const camel = (s) => s.replace(/_([a-z])/g, (m, c) => c.toUpperCase());
const rowsOf = (r) => (Array.isArray(r) ? r : (r && r.rows) || []);

function ddl() {
  const out = [];
  for (const { table, key, cols } of Object.values(TABLES)) {
    const all = Object.assign({ root_id: 'uuid' }, cols);
    const lines = Object.entries(all).map(([c, type]) => '  ' + c + ' ' + type + (key.includes(c) || c === 'root_id' ? ' NOT NULL' : ''));
    out.push('CREATE TABLE IF NOT EXISTS ' + table + ' (\n' + lines.join(',\n') + ',\n  synced_at timestamptz NOT NULL DEFAULT now(),\n  PRIMARY KEY (' + key.join(', ') + ')\n)');
    out.push('CREATE INDEX IF NOT EXISTS ' + table + '_root ON ' + table + ' (root_id)');
    if (INDEXED[table]) { out.push('CREATE INDEX IF NOT EXISTS ' + table + '_' + INDEXED[table] + ' ON ' + table + ' (' + INDEXED[table] + ')'); }
  }
  // org_id '' is the person's values with no organization named.
  out.push(`CREATE TABLE IF NOT EXISTS gi_pref_cache (
  sub        uuid NOT NULL,
  org_id     text NOT NULL DEFAULT '',
  etag       text,
  body       jsonb NOT NULL,
  stale      boolean NOT NULL DEFAULT false,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sub, org_id)
)`);
  out.push('CREATE INDEX IF NOT EXISTS gi_pref_cache_stale ON gi_pref_cache (fetched_at) WHERE stale');
  out.push(`CREATE TABLE IF NOT EXISTS gi_sync_state (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  update_date timestamptz NOT NULL DEFAULT now()
)`);
  return out;
}

/**
 * @param {{ gateiron: string, clientId: string, clientSecret: string, ns: string,
 *   db: { query: (sql: string, params?: any[]) => Promise<any>, tx: (fn: (client: { query: Function }) => Promise<any>) => Promise<any> },
 *   fetch?: typeof fetch, pollMs?: number, pageSize?: number, log?: (msg: string) => void }} opts
 */
function createSync(opts) {
  for (const k of ['gateiron', 'clientId', 'clientSecret', 'ns', 'db']) { if (!opts || !opts[k]) { throw new Error('createSync: ' + k + ' is required'); } }
  const base = String(opts.gateiron).replace(/\/+$/, '');
  const ns = opts.ns;
  const db = opts.db;
  const f = opts.fetch || globalThis.fetch;
  const pollMs = opts.pollMs || POLL_MS;
  const pageSize = opts.pageSize || PAGE;
  const log = opts.log || ((m) => console.error(m));
  const auth = 'Basic ' + Buffer.from(encodeURIComponent(opts.clientId) + ':' + encodeURIComponent(opts.clientSecret)).toString('base64');

  const q = async (c, sql, params) => rowsOf(await c.query(sql, params));
  const tx = (fn) => db.tx((client) => fn(client));

  async function call(method, path, { headers, body, timeout = FEED_TIMEOUT_MS } = {}) {
    const h = Object.assign({ authorization: auth, accept: 'application/json' }, headers || {});
    if (body !== undefined) { h['content-type'] = 'application/json'; }
    const r = await f(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
    let json = null;
    const text = await r.text();
    try { json = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
    return { status: r.status, etag: r.headers.get('etag'), body: json };
  }
  const fail = (what, r) => Object.assign(new Error('GateIron ' + what + ': ' + r.status + (r.body && r.body.error ? ' ' + r.body.error : '')), { status: r.status, body: r.body });

  // STATE
  async function getState(c, key) {
    const r = (await q(c, 'SELECT value FROM gi_sync_state WHERE key = $1', [key]))[0];
    return r ? r.value : null;
  }
  const setState = (c, key, value) => q(c, `INSERT INTO gi_sync_state (key, value, update_date) VALUES ($1, $2, now())
                                            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, update_date = now()`, [key, JSON.stringify(value)]);

  // ROWS
  async function upsert(c, topic, rootId, p) {
    const { table, key, cols } = TABLES[topic];
    const names = ['root_id', ...Object.keys(cols)];
    const values = names.map((n) => {
      if (n === 'root_id') { return rootId; }
      const v = p[camel(n)];
      return v === undefined ? null : cols[n] === 'jsonb' && v !== null ? JSON.stringify(v) : v;
    });
    const sets = names.filter((n) => !key.includes(n)).map((n) => n + ' = EXCLUDED.' + n).concat('synced_at = now()');
    await q(c, 'INSERT INTO ' + table + ' (' + names.join(', ') + ') VALUES (' + names.map((n, i) => '$' + (i + 1)).join(', ') + ')' +
      ' ON CONFLICT (' + key.join(', ') + ') DO UPDATE SET ' + sets.join(', '), values);
  }
  async function remove(c, topic, rootId, p) {
    const { table, key } = TABLES[topic];
    await q(c, 'DELETE FROM ' + table + ' WHERE ' + key.map((k, i) => k + ' = $' + (i + 1)).join(' AND '), key.map((k) => (k === 'root_id' ? rootId : p[camel(k)])));
  }
  async function dropRoot(c, rootId) {
    for (const { table } of Object.values(TABLES)) { await q(c, 'DELETE FROM ' + table + ' WHERE root_id = $1', [rootId]); }
  }
  // A domain is kept only while verified.
  const keep = (topic, p) => topic !== 'org_domain' || p.status === 'verified';

  // One event, inside the caller's transaction. Answers a root newly linked, which needs its snapshot.
  async function apply(c, ev) {
    const p = ev.payload || {};
    const rootId = ev.rootId || p.rootId || null;
    if (ev.topic === 'org_product') {
      if ((ev.ns || p.ns) !== ns || !rootId) { return null; }
      if (ev.op === 'delete' || p.status !== 'active') { await dropRoot(c, rootId); return null; }
      return rootId;
    }
    if (ev.topic === 'pref') {
      if (ev.userId) { await q(c, 'UPDATE gi_pref_cache SET stale = true WHERE sub = $1', [ev.userId]); }
      if (rootId && !ev.userId) { await q(c, 'UPDATE gi_pref_cache SET stale = true WHERE org_id IN (SELECT id::text FROM gi_org WHERE root_id = $1)', [rootId]); }
      return null;
    }
    // A person joining or leaving changes which organization's defaults and locks reach them.
    if (ev.topic === 'membership' && (ev.userId || p.userId)) { await q(c, 'UPDATE gi_pref_cache SET stale = true WHERE sub = $1', [ev.userId || p.userId]); }
    if (!TABLES[ev.topic] || !rootId) { return null; }
    if (ev.topic === 'member_role' && (ev.ns || p.ns) !== ns) { return null; }
    if (ev.op === 'delete' || !keep(ev.topic, p)) { await remove(c, ev.topic, rootId, p); } else { await upsert(c, ev.topic, rootId, p); }
    return null;
  }

  // A root made to match its snapshot: every row upserted, every row it lacks deleted. Answers the snapshot's seq.
  async function applySnapshot(rootId) {
    const r = await call('GET', '/api/v1/orgs/' + encodeURIComponent(rootId));
    if (r.status === 404 || r.status === 403) { await tx((c) => dropRoot(c, rootId)); return null; }
    if (r.status !== 200 || !r.body) { throw fail('snapshot ' + rootId, r); }
    const snap = r.body;
    await tx(async (c) => {
      for (const [topic, list] of Object.entries(SNAPSHOT)) {
        const { table, key } = TABLES[topic];
        const rows = (snap[list] || []).filter((p) => keep(topic, p) && (topic !== 'member_role' || p.ns === ns));
        const wanted = new Set(rows.map((p) => key.map((k) => (k === 'root_id' ? rootId : String(p[camel(k)]))).join('|')));
        for (const p of rows) { await upsert(c, topic, rootId, p); }
        const as = key.map((k, i) => k + ' AS k' + i).join(', ');
        for (const have of await q(c, 'SELECT ' + as + ' FROM ' + table + ' WHERE root_id = $1', [rootId])) {
          const vals = key.map((k, i) => have['k' + i]);
          if (!wanted.has(vals.map(String).join('|'))) {
            await q(c, 'DELETE FROM ' + table + ' WHERE ' + key.map((k, i) => k + ' = $' + (i + 1)).join(' AND '), vals);
          }
        }
      }
    });
    return snap.seq == null ? null : Number(snap.seq);
  }

  // RECONCILE: every linked root matched to its snapshot, and roots no longer linked dropped. Answers the lowest
  // snapshot seq, or null with no roots.
  async function reconcile() {
    const r = await call('GET', '/api/v1/orgs');
    if (r.status !== 200 || !r.body) { throw fail('orgs', r); }
    const roots = (Array.isArray(r.body) ? r.body : r.body.orgs || []).map((o) => o.id);
    let low = null;
    for (const id of roots) {
      const seq = await applySnapshot(id);
      if (seq != null) { low = low == null ? seq : Math.min(low, seq); }
    }
    await tx(async (c) => {
      const linked = new Set(roots);
      const held = new Set();
      for (const { table } of Object.values(TABLES)) { for (const o of await q(c, 'SELECT DISTINCT root_id AS root FROM ' + table)) { held.add(o.root); } }
      for (const root of held) { if (!linked.has(root)) { await dropRoot(c, root); } }
      await setState(c, 'reconciled', new Date().toISOString());
    });
    return low;
  }

  // RESYNC: reconcile, every cached preference marked stale, and the cursor set to `next` (from the 410), else the
  // lowest snapshot seq, else 0.
  async function resync(next) {
    const low = await reconcile();
    const cursor = next != null ? Number(next) : low != null ? low : 0;
    await tx(async (c) => {
      await q(c, 'UPDATE gi_pref_cache SET stale = true');
      await setState(c, 'awaiting', []);
      await setState(c, 'cursor', cursor);
    });
    return cursor;
  }

  // A root newly linked waits in gi_sync_state 'awaiting', saved with the cursor that passed its link, until its
  // snapshot is applied; each poll starts by taking the snapshots still owed.
  async function snapshotAwaited(rootId) {
    await applySnapshot(rootId);
    await tx(async (c) => { await setState(c, 'awaiting', ((await getState(c, 'awaiting')) || []).filter((r) => r !== rootId)); });
  }

  // POLL: pages of events applied in order until the feed is read. One runs at a time; a ping during one runs
  // another after it.
  let running = null; let again = false;
  async function readFeed() {
    let cursor = await getState(db, 'cursor');
    if (cursor == null) { cursor = await resync(null); }
    for (const root of (await getState(db, 'awaiting')) || []) { await snapshotAwaited(root); }
    for (let guard = 0; guard < 10000; guard++) {
      const r = await call('GET', '/api/v1/changes?after=' + Number(cursor) + '&limit=' + pageSize);
      if (r.status === 410) { cursor = await resync(r.body && r.body.next); continue; }
      if (r.status !== 200 || !r.body) { throw fail('changes', r); }
      const events = r.body.events || [];
      const next = Number(r.body.next);
      const linked = [];
      await tx(async (c) => {
        for (const ev of events) { const root = await apply(c, ev); if (root) { linked.push(root); } }
        if (linked.length) { await setState(c, 'awaiting', [...new Set([...((await getState(c, 'awaiting')) || []), ...linked])]); }
        await setState(c, 'cursor', next);
      });
      for (const root of new Set(linked)) { await snapshotAwaited(root); }
      cursor = next;
      if (events.length < pageSize) { break; }
    }
    await refreshStale();
    await registryBody();
    const at = await getState(db, 'reconciled');
    if (!at || Date.now() - Date.parse(at) > RECONCILE_MS) { await reconcile(); }
  }
  function poll() {
    if (running) { again = true; return running; }
    running = (async () => {
      try {
        do { again = false; await readFeed(); } while (again);
      } finally { running = null; }
    })();
    return running;
  }

  let timer = null;
  const tick = () => { poll().catch((e) => log('gateiron sync: ' + e.message)); };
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

  /** Express-compatible: answers 204 and reads the feed. */
  function pingHandler(req, res) {
    tick();
    if (typeof res.status === 'function') { res.status(204).end(); } else { res.statusCode = 204; res.end(); }
  }

  // PREFERENCES
  let registry = null;   // { at, etag, body }
  async function registryBody() {
    if (registry && Date.now() - registry.at < REGISTRY_MAX_AGE_MS) { return registry.body; }
    if (!registry) {
      const stored = await getState(db, 'registry');
      if (stored) { registry = { at: 0, etag: stored.etag, body: stored.body }; }
    }
    try {
      const r = await call('GET', '/prefs/v1/registry', { headers: registry && registry.etag ? { 'if-none-match': registry.etag } : {}, timeout: PREFS_TIMEOUT_MS });
      if (r.status === 304 && registry) { registry.at = Date.now(); } else if (r.status === 200 && r.body) {
        registry = { at: Date.now(), etag: r.etag, body: r.body };
        await setState(db, 'registry', { etag: r.etag, body: r.body });
      }
    } catch (e) { /* unreachable: the stored copy serves */ }
    return registry ? registry.body : null;
  }
  // The registry's defaults for ui and this product's keys, shaped as GateIron's answer for a person.
  async function defaults() {
    const body = await registryBody();
    const keys = !body ? [] : Array.isArray(body) ? body : Array.isArray(body.keys) ? body.keys
      : Array.isArray(body.products) ? body.products.flatMap((p) => (p.keys || []).map((k) => Object.assign({ ns: p.ns }, k))) : [];
    const values = {};
    for (const k of keys) {
      const kns = k.ns || String(k.key).split('.')[0];
      if (kns === 'ui' || kns === ns) { values[k.key] = { value: k.default, source: 'default', lockedBy: null }; }
    }
    return { version: null, ns, values };
  }

  const subjectPath = (sub, org) => '/prefs/v1/subjects/user/' + encodeURIComponent(sub) + '?ns=' + encodeURIComponent(ns) + (org ? '&org=' + encodeURIComponent(org) : '');
  const cached = async (sub, org) => (await q(db, 'SELECT etag, body, stale, fetched_at AS fetched FROM gi_pref_cache WHERE sub = $1 AND org_id = $2', [sub, org]))[0] || null;
  const store = (sub, org, etag, body) => q(db, `INSERT INTO gi_pref_cache (sub, org_id, etag, body, stale, fetched_at) VALUES ($1, $2, $3, $4, false, now())
    ON CONFLICT (sub, org_id) DO UPDATE SET etag = EXCLUDED.etag, body = EXCLUDED.body, stale = false, fetched_at = now()`, [sub, org, etag, JSON.stringify(body)]);

  // Asks GateIron, revalidating the cached copy. Answers the body, or null for a person GateIron will not answer for
  // (404 or 403), whose cached copy goes.
  async function fetchPrefs(sub, org, row) {
    const r = await call('GET', subjectPath(sub, org), { headers: row && row.etag ? { 'if-none-match': row.etag } : {}, timeout: PREFS_TIMEOUT_MS });
    if (r.status === 304 && row) {
      await q(db, 'UPDATE gi_pref_cache SET stale = false, fetched_at = now() WHERE sub = $1 AND org_id = $2', [sub, org]);
      return row.body;
    }
    if (r.status === 200 && r.body) {
      await store(sub, org, r.etag || (r.body.version != null ? String(r.body.version) : null), r.body);
      return r.body;
    }
    if (r.status === 404 || r.status === 403) {
      await q(db, 'DELETE FROM gi_pref_cache WHERE sub = $1 AND org_id = $2', [sub, org]);
      return null;
    }
    throw fail('prefs', r);
  }

  const prefs = {
    /** A person's resolved ui and product values in an organization (or none). @param {string} sub @param {{ org?: string }} [o] */
    async get(sub, o = {}) {
      const org = o.org ? String(o.org) : '';
      const row = await cached(sub, org);
      if (row && !row.stale && Date.now() - new Date(row.fetched).getTime() < PREFS_MAX_AGE_MS) { return row.body; }
      try {
        const body = await fetchPrefs(sub, org, row);
        return body || defaults();
      } catch (e) {
        return row ? row.body : defaults();
      }
    },
    /** Written through to GateIron. Throws with .status 412 when the cached version is stale, 409 when enforced.
     * @param {string} sub @param {{ set?: object, reset?: string[], here?: boolean }} changes @param {{ org?: string }} [o] */
    async set(sub, changes, o = {}) {
      const org = o.org ? String(o.org) : '';
      let row = await cached(sub, org);
      if (!row || !row.etag) { await fetchPrefs(sub, org, row); row = await cached(sub, org); }
      if (!row || !row.etag) { throw new Error('GateIron prefs: no version to write against for ' + sub); }
      const r = await call('PATCH', subjectPath(sub, org), { headers: { 'if-match': row.etag }, body: changes || {}, timeout: PREFS_TIMEOUT_MS * 2 });
      if (r.status !== 200 && r.status !== 204) {
        if (r.status === 412) { await q(db, 'UPDATE gi_pref_cache SET stale = true WHERE sub = $1', [sub]); }
        throw fail('prefs write', r);
      }
      await q(db, 'UPDATE gi_pref_cache SET stale = true WHERE sub = $1', [sub]);
      return (await fetchPrefs(sub, org, null)) || defaults();
    },
  };

  // A poll refreshes cached preferences the feed marked stale, a bounded number each time. An entry GateIron refuses
  // goes; one it fails on stays stale. GateIron unreachable, refusing the site's credentials (401) or asking it to slow
  // down (429) ends the round.
  async function refreshStale() {
    const rows = await q(db, 'SELECT sub, org_id AS org, etag, body FROM gi_pref_cache WHERE stale ORDER BY fetched_at LIMIT ' + REFRESH_PER_POLL);
    for (const row of rows) {
      try { await fetchPrefs(row.sub, row.org, row); } catch (e) {
        if (e.status == null || e.status === 401 || e.status === 429) { return; }
        if (e.status >= 400 && e.status < 500) { await q(db, 'DELETE FROM gi_pref_cache WHERE sub = $1 AND org_id = $2', [row.sub, row.org]); }
      }
    }
  }

  async function migrate() {
    await tx(async (c) => { for (const s of ddl()) { await q(c, s); } });
  }

  return { migrate, start, stop, poll, reconcile, resync, pingHandler, prefs };
}

module.exports = { createSync };
