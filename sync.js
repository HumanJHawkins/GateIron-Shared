'use strict';
// A SITE'S COPY OF GATEIRON'S ORGANIZATIONS AND PREFERENCES (GateIron.com docs/shared/ORGS-AND-PREFERENCES.md, "The Change
// Feed" and "The Site's Copy"). The gi_* tables in the site's own Postgres follow GateIron's change feed: events are
// applied in seq order with the cursor saved in the same transaction, a 410 or a first start rebuilds from snapshots,
// and a nightly reconciliation repairs drift. A person's preferences are prefs.js's cache, stored in gi_pref_cache
// and gi_sync_state. Node's built-ins only; the site passes its own Postgres client.

const { prefsCache, client, fail, poller } = require('./prefs');

const PAGE = 500;
const POLL_MS = 60 * 1000;
const RECONCILE_MS = 24 * 3600 * 1000;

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
  // A person's roles on a node, only those this site's manifest reads (ns 'gi' for GateIron's own).
  role_grant: { table: 'gi_role_grant', key: ['org_id', 'user_id', 'ns', 'role'],
    cols: { org_id: 'uuid', user_id: 'uuid', ns: 'text', role: 'text', granted_by: 'uuid', granted_at: 'timestamptz' } },
  class: { table: 'gi_class', key: ['id'],
    cols: { id: 'uuid', org_id: 'uuid', title: 'text', code: 'text', label: 'text', status: 'text', external_refs: 'jsonb', version: 'bigint',
      create_date: 'timestamptz', update_date: 'timestamptz' } },
  enrollment: { table: 'gi_enrollment', key: ['class_id', 'user_id'],
    cols: { class_id: 'uuid', user_id: 'uuid', role: 'text', is_primary: 'boolean', begin_date: 'date', end_date: 'date', create_date: 'timestamptz' } },
};
// The snapshot's list for each topic (GET /api/v1/orgs/:rootId).
const SNAPSHOT = { org: 'orgs', org_domain: 'domains', membership: 'memberships', member_role: 'memberRoles', role_grant: 'roleGrants', class: 'classes', enrollment: 'enrollments' };
const INDEXED = { gi_membership: 'user_id', gi_enrollment: 'user_id', gi_member_role: 'user_id', gi_role_grant: 'user_id' };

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
  // A grant holds until it is removed (GateIron.com GN-2805): the dates 0.41.0 kept go.
  out.push('ALTER TABLE gi_role_grant DROP COLUMN IF EXISTS starts_on, DROP COLUMN IF EXISTS ends_on');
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
  const ns = opts.ns;
  const db = opts.db;
  const pageSize = opts.pageSize || PAGE;
  const call = client(opts);

  const q = async (c, sql, params) => rowsOf(await c.query(sql, params));
  const tx = (fn) => db.tx((c) => fn(c));

  // STATE
  async function getState(c, key) {
    const r = (await q(c, 'SELECT value FROM gi_sync_state WHERE key = $1', [key]))[0];
    return r ? r.value : null;
  }
  const setState = (c, key, value) => q(c, `INSERT INTO gi_sync_state (key, value, update_date) VALUES ($1, $2, now())
                                            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, update_date = now()`, [key, JSON.stringify(value)]);

  // PREFERENCES: prefs.js's store over gi_pref_cache ('p:<sub>', a row per organization, '' for none) and gi_sync_state
  // (every other key).
  const store = {
    async get(key) {
      if (!key.startsWith('p:')) { return getState(db, key); }
      const rows = await q(db, 'SELECT org_id AS org, etag, body, stale, fetched_at AS fetched FROM gi_pref_cache WHERE sub = $1', [key.slice(2)]);
      if (!rows.length) { return null; }
      return Object.fromEntries(rows.map((r) => [r.org, { etag: r.etag, body: r.body, stale: r.stale, fetchedAt: new Date(r.fetched).getTime() }]));
    },
    async set(key, value) {
      if (!key.startsWith('p:')) { return setState(db, key, value); }
      const sub = key.slice(2);
      const orgs = Object.keys(value || {});
      await tx(async (c) => {
        await q(c, 'DELETE FROM gi_pref_cache WHERE sub = $1 AND NOT (org_id = ANY($2::text[]))', [sub, orgs]);
        for (const org of orgs) {
          const e = value[org];
          await q(c, `INSERT INTO gi_pref_cache (sub, org_id, etag, body, stale, fetched_at) VALUES ($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0))
            ON CONFLICT (sub, org_id) DO UPDATE SET etag = EXCLUDED.etag, body = EXCLUDED.body, stale = EXCLUDED.stale, fetched_at = EXCLUDED.fetched_at`,
          [sub, org, e.etag, JSON.stringify(e.body), !!e.stale, e.fetchedAt]);
        }
      });
    },
    async stale(limit) {
      return (await q(db, 'SELECT sub FROM gi_pref_cache WHERE stale GROUP BY sub ORDER BY min(fetched_at) LIMIT ' + Number(limit))).map((r) => r.sub);
    },
  };
  const cache = prefsCache({ call, ns, store });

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
    if (ev.topic === 'pref') { return null; }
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

  // RESYNC: reconcile, the preferences' epoch moved, and the cursor set to `next` (from the 410), else the
  // lowest snapshot seq, else 0.
  async function resync(next) {
    const low = await reconcile();
    const cursor = next != null ? Number(next) : low != null ? low : 0;
    await cache.bump();
    await tx(async (c) => {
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

  // POLL: pages of events applied in order until the feed is read.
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
      // Preferences are marked before the cursor moves; a page applied again marks them again, which is harmless.
      await cache.note(events);
      await tx(async (c) => {
        for (const ev of events) { const root = await apply(c, ev); if (root) { linked.push(root); } }
        if (linked.length) { await setState(c, 'awaiting', [...new Set([...((await getState(c, 'awaiting')) || []), ...linked])]); }
        await setState(c, 'cursor', next);
      });
      for (const root of new Set(linked)) { await snapshotAwaited(root); }
      cursor = next;
      if (events.length < pageSize) { break; }
    }
    await cache.flushAll();
    await cache.refresh();
    await cache.registryBody();
    const at = await getState(db, 'reconciled');
    if (!at || Date.now() - Date.parse(at) > RECONCILE_MS) { await reconcile(); }
  }
  async function migrate() {
    await tx(async (c) => { for (const s of ddl()) { await q(c, s); } });
  }

  const run = poller(readFeed, opts.pollMs || POLL_MS, opts.log || ((m) => console.error(m)), 'gateiron sync');
  return { migrate, start: run.start, stop: run.stop, poll: run.poll, reconcile, resync, pingHandler: run.pingHandler, prefs: cache.prefs };
}

module.exports = { createSync };
