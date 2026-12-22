'use strict';
// gateiron-shared/sync against a fake GateIron (node:http) and a real Postgres database, gateiron_qa_sync, made and
// dropped here. GI_SYNC_TEST_URL names a Postgres server and a role that may create databases; by default, the
// local devstack's superuser on gateiron_dev's server (GateIron.com/.env and devstack/.env, found from
// GI_SYNC_TEST_HOME, the folder holding GateIron.com, by default this repository's parent). pg comes from this
// repository's node_modules (CI installs it) or GateIron.com's. Without them, the tests skip.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { createSync } = require('../sync');

const DB_NAME = 'gateiron_qa_sync';
const home = process.env.GI_SYNC_TEST_HOME || path.resolve(__dirname, '../..');
const gateironCom = path.join(home, 'GateIron.com');
const devstack = path.resolve(home, '../devstack');

const envOf = (file) => {
  try {
    return Object.fromEntries(fs.readFileSync(file, 'utf8').split('\n').map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(l)).filter(Boolean)
      .map((m) => [m[1], m[2].trim().replace(/^(['"])(.*)\1$/, '$2')]));
  } catch (e) { return {}; }
};
function serverUrl() {
  if (process.env.GI_SYNC_TEST_URL) { return process.env.GI_SYNC_TEST_URL; }
  const dev = envOf(path.join(gateironCom, '.env')).DATABASE_URL;
  const pass = envOf(path.join(devstack, '.env')).POSTGRES_PASSWORD;
  if (!dev || !pass) { return null; }
  const u = new URL(dev);
  u.username = 'postgres'; u.password = encodeURIComponent(pass);
  return u.toString();
}
function loadPg() {
  for (const paths of [undefined, [gateironCom]]) {
    try { return require(require.resolve('pg', paths && { paths })); } catch (e) { /* next */ }
  }
  return null;
}
const pg = loadPg();
const url = serverUrl();
const skip = !pg || !url ? 'needs pg and a Postgres server (GI_SYNC_TEST_URL)' : false;
const urlFor = (name) => { const u = new URL(url); u.pathname = '/' + name; return u.toString(); };

// THE FAKE GATEIRON: the truth for each root, the feed it writes, and the preferences of each person.
function fakeGateIron(ns) {
  const st = { seq: 0, lo: 1, events: [], roots: new Map(), prefs: new Map(), down: false, asked: [], snapFails: new Set(), answers: new Map() };
  st.registry = { products: [{ ns: 'ui', keys: [{ key: 'ui.theme', default: 'system' }] }, { ns, keys: [{ key: ns + '.mail.digest', default: 'daily' }] }, { ns: 'other', keys: [{ key: 'other.x.y', default: 1 }] }] };
  const emit = (e) => { st.events.push(Object.assign({ seq: ++st.seq, at: new Date().toISOString(), userId: null, ns: null }, e)); };
  const LISTS = {
    org: ['orgs', (p) => p.id], org_domain: ['domains', (p) => p.domain], membership: ['memberships', (p) => p.orgId + ':' + p.userId],
    member_role: ['memberRoles', (p) => p.orgId + ':' + p.userId + ':' + p.ns], role_grant: ['roleGrants', (p) => p.orgId + ':' + p.userId + ':' + p.ns + '.' + p.role], class: ['classes', (p) => p.id], enrollment: ['enrollments', (p) => p.classId + ':' + p.userId],
  };
  st.link = (rootId, name) => {
    st.roots.set(rootId, { orgs: new Map(), domains: new Map(), memberships: new Map(), memberRoles: new Map(), roleGrants: new Map(), classes: new Map(), enrollments: new Map() });
    emit({ topic: 'org_product', op: 'upsert', id: rootId + ':' + ns, rootId, ns, payload: { rootId, ns, status: 'active' } });
    st.put('org', rootId, { id: rootId, parentId: null, rootId, kind: 'org', name, status: 'active', version: 1 });
  };
  st.unlink = (rootId) => {
    st.roots.delete(rootId);
    emit({ topic: 'org_product', op: 'upsert', id: rootId + ':' + ns, rootId, ns, payload: { rootId, ns, status: 'ended' } });
  };
  st.put = (topic, rootId, p, quiet) => {
    const [list, key] = LISTS[topic];
    st.roots.get(rootId)[list].set(key(p), p);
    if (!quiet) { emit({ topic, op: 'upsert', id: key(p), rootId, userId: p.userId || null, ns: topic === 'member_role' ? p.ns : null, payload: p }); }
  };
  st.del = (topic, rootId, p, quiet) => {
    const [list, key] = LISTS[topic];
    st.roots.get(rootId)[list].delete(key(p));
    if (!quiet) { emit({ topic, op: 'delete', id: key(p), rootId, userId: p.userId || null, payload: p }); }
  };
  st.setPref = (sub, key, value) => {
    const p = st.prefs.get(sub) || { version: 0, values: {} };
    p.version++; p.values[key] = { value, source: 'yours', lockedBy: null };
    st.prefs.set(sub, p);
    emit({ topic: 'pref', op: 'upsert', id: sub + ':' + key, userId: sub, ns: key.split('.')[0], payload: { key, value } });
  };
  st.prune = () => { st.lo = st.seq + 1; st.events = []; };

  const send = (res, status, body, headers) => { res.writeHead(status, Object.assign({ 'content-type': 'application/json' }, headers || {})).end(body === undefined ? '' : JSON.stringify(body)); };
  st.server = http.createServer((req, res) => {
    if (st.down) { req.socket.destroy(); return; }
    const u = new URL(req.url, 'http://x');
    st.asked.push(req.method + ' ' + u.pathname + u.search);
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let m;
      if (u.pathname === '/api/v1/changes') {
        const after = Number(u.searchParams.get('after') || 0); const limit = Number(u.searchParams.get('limit') || 500);
        if (after < st.lo - 1) { return send(res, 410, { resync: true, next: st.seq }); }
        const events = st.events.filter((e) => e.seq > after).slice(0, limit);
        return send(res, 200, { events, next: events.length === limit ? events[events.length - 1].seq : Math.max(after, st.seq) });
      }
      if (u.pathname === '/api/v1/orgs') { return send(res, 200, { orgs: [...st.roots.keys()].map((id) => ({ id, name: st.roots.get(id).orgs.get(id).name, version: 1 })) }); }
      if ((m = /^\/api\/v1\/orgs\/([^/]+)$/.exec(u.pathname))) {
        const r = st.roots.get(m[1]);
        if (st.snapFails.has(m[1])) { return send(res, 500, { error: 'Something went wrong.' }); }
        if (!r) { return send(res, 404, { error: 'No such organization.' }); }
        const snap = { seq: st.seq };
        for (const [list] of Object.values(LISTS)) { snap[list] = [...r[list].values()]; }
        return send(res, 200, snap);
      }
      if ((m = /^\/prefs\/v1\/subjects\/user\/([^/]+)$/.exec(u.pathname))) {
        if (u.searchParams.get('ns') !== ns) { return send(res, 400, { error: 'ns' }); }
        if (st.answers.has(m[1])) { return send(res, st.answers.get(m[1]), { error: 'Refused.' }); }
        const p = st.prefs.get(m[1]);
        if (!p) { return send(res, 404, { error: 'This person has not used this site.' }); }
        const etag = '"' + p.version + '"';
        if (req.method === 'GET') {
          if (req.headers['if-none-match'] === etag) { res.writeHead(304, { etag }).end(); return; }
          return send(res, 200, { version: p.version, ns, values: p.values }, { etag });
        }
        if (req.method === 'PATCH') {
          if (req.headers['if-match'] !== etag) { return send(res, 412, { error: 'Changed since you read it.' }); }
          for (const [k, v] of Object.entries(JSON.parse(raw).set || {})) { st.setPref(m[1], k, v); }
          const q = st.prefs.get(m[1]);
          return send(res, 200, { version: q.version, ns, values: q.values }, { etag: '"' + q.version + '"' });
        }
      }
      if (u.pathname === '/prefs/v1/registry') { return send(res, 200, st.registry, { etag: '"r1"' }); }
      send(res, 404, { error: 'Not found.' });
    });
  });
  return st;
}

let admin; let pool; let gi; let base;
const db = () => ({
  query: (sql, params) => pool.query(sql, params),
  tx: async (fn) => {
    const c = await pool.connect();
    try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
  },
});
const NS = 'nue';
const make = (more) => createSync(Object.assign({ gateiron: base, clientId: 'nue-test', clientSecret: 'secret', ns: NS, db: db(), log: () => {} }, more));
const one = async (sql, params) => (await pool.query(sql, params)).rows[0];
const count = async (table, where = 'true', params = []) => Number((await one('SELECT count(*) AS n FROM ' + table + ' WHERE ' + where, params)).n);

const A = crypto.randomUUID(); const U = crypto.randomUUID(); const C = crypto.randomUUID();
const p1 = crypto.randomUUID(); const p2 = crypto.randomUUID(); const p3 = crypto.randomUUID();

test.before(async () => {
  if (skip) { return; }
  admin = new pg.Client({ connectionString: urlFor('postgres') });
  await admin.connect();
  await admin.query('DROP DATABASE IF EXISTS ' + DB_NAME);
  await admin.query('CREATE DATABASE ' + DB_NAME);
  pool = new pg.Pool({ connectionString: urlFor(DB_NAME), max: 4 });
  gi = fakeGateIron(NS);
  await new Promise((r) => gi.server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + gi.server.address().port;
});
test.after(async () => {
  if (skip) { return; }
  gi.server.close();
  await pool.end();
  await admin.query('DROP DATABASE IF EXISTS ' + DB_NAME);
  await admin.end();
});

test('migrate makes the copy tables, and again changes nothing', { skip }, async () => {
  const sync = make();
  await sync.migrate();
  await sync.migrate();
  const t = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'gi\\_%' ORDER BY 1")).rows.map((r) => r.table_name);
  assert.deepEqual(t, ['gi_class', 'gi_enrollment', 'gi_member_role', 'gi_membership', 'gi_org', 'gi_org_domain', 'gi_pref_cache', 'gi_role_grant', 'gi_sync_state']);
});

test('applies the feed in order from its cursor, paging, a delete after its create', { skip }, async () => {
  gi.link(A, 'Hood River');
  const unit = crypto.randomUUID();
  gi.put('org', A, { id: unit, parentId: A, rootId: A, kind: 'unit', label: 'school', name: 'May Street', status: 'active', version: 1 });
  gi.put('membership', A, { orgId: A, userId: p1, role: 'admin', status: 'active', source: 'created' });
  gi.put('membership', A, { orgId: unit, userId: p2, role: 'member', status: 'active', source: 'invite' });
  gi.put('member_role', A, { orgId: A, userId: p1, ns: NS, roleKey: 'staff' });
  gi.put('member_role', A, { orgId: A, userId: p1, ns: 'other', roleKey: 'boss' });
  gi.put('role_grant', A, { orgId: A, userId: p1, ns: 'gi', role: 'teacher', grantedBy: p2, grantedAt: new Date().toISOString() });
  gi.put('role_grant', A, { orgId: unit, userId: p2, ns: 'gi', role: 'student' });
  gi.del('role_grant', A, { orgId: unit, userId: p2, ns: 'gi', role: 'student' });
  gi.put('class', A, { id: C, orgId: unit, title: 'Robotics', code: 'ROB1', status: 'active', externalRefs: { nue: '9' }, version: 1 });
  gi.put('enrollment', A, { classId: C, userId: p2, role: 'student', isPrimary: false });
  gi.put('org_domain', A, { rootId: A, domain: 'hoodriver.example', status: 'verified', verifiedAt: new Date().toISOString() });
  gi.put('org_domain', A, { rootId: A, domain: 'pending.example', status: 'pending' });
  gi.put('org', A, { id: A, parentId: null, rootId: A, kind: 'org', name: 'Hood River County SD', status: 'active', version: 2 });
  gi.put('membership', A, { orgId: A, userId: p3, role: 'member', status: 'active', source: 'roster' });
  gi.del('membership', A, { orgId: A, userId: p3 });

  const sync = make({ pageSize: 3 });
  await sync.poll();
  assert.equal((await one('SELECT name, version FROM gi_org WHERE id = $1', [A])).name, 'Hood River County SD', 'the later upsert wins');
  assert.equal(Number((await one('SELECT version FROM gi_org WHERE id = $1', [A])).version), 2);
  assert.equal((await one('SELECT root_id, label FROM gi_org WHERE id = $1', [unit])).label, 'school');
  assert.equal(await count('gi_membership', 'root_id = $1', [A]), 2, 'p3 came and went');
  assert.equal(await count('gi_membership', 'user_id = $1', [p3]), 0);
  assert.equal(await count('gi_member_role'), 1, "another product's role is not kept");
  assert.equal((await one('SELECT role_key FROM gi_member_role WHERE user_id = $1', [p1])).role_key, 'staff');
  const g = await one('SELECT role, granted_by FROM gi_role_grant WHERE user_id = $1', [p1]);
  assert.deepEqual([g.role, g.granted_by], ['teacher', p2], 'a role grant is kept with who granted it');
  assert.equal(await count('information_schema.columns', "table_name = 'gi_role_grant' AND column_name IN ('starts_on', 'ends_on')"), 0, 'and no dates');
  assert.equal(await count('gi_role_grant'), 1, 'a removed grant is gone');
  assert.deepEqual((await one('SELECT external_refs FROM gi_class WHERE id = $1', [C])).external_refs, { nue: '9' });
  assert.equal((await one('SELECT role FROM gi_enrollment WHERE class_id = $1', [C])).role, 'student');
  assert.deepEqual((await pool.query('SELECT domain FROM gi_org_domain')).rows.map((r) => r.domain), ['hoodriver.example'], 'only verified domains');
  assert.equal(Number((await one("SELECT value FROM gi_sync_state WHERE key = 'cursor'")).value), gi.seq);
  assert.ok(gi.asked.some((a) => /changes\?after=\d+&limit=3/.test(a)));
});

test('a restart resumes from the saved cursor', { skip }, async () => {
  const saved = Number((await one("SELECT value FROM gi_sync_state WHERE key = 'cursor'")).value);
  gi.put('class', A, { id: C, orgId: A, title: 'Robotics II', code: 'ROB2', status: 'active', externalRefs: {}, version: 2 });
  gi.asked.length = 0;
  const sync = make();
  await sync.poll();
  assert.equal(gi.asked[0], 'GET /api/v1/changes?after=' + saved + '&limit=500');
  assert.ok(!gi.asked.some((a) => a.startsWith('GET /api/v1/orgs')), 'no snapshot needed');
  assert.equal((await one('SELECT title FROM gi_class WHERE id = $1', [C])).title, 'Robotics II');
});

test('the ping handler reads the feed at once and answers 204', { skip }, async () => {
  const sync = make();
  gi.put('enrollment', A, { classId: C, userId: p1, role: 'teacher', isPrimary: true });
  let status = 0;
  sync.pingHandler({}, { status(s) { status = s; return this; }, end() {} });
  assert.equal(status, 204);
  await sync.poll();
  assert.equal(await count('gi_enrollment', 'user_id = $1 AND is_primary', [p1]), 1);
});

test('a 410 resyncs from snapshots and reads on from its next', { skip }, async () => {
  // While the site was away, changes it never read: the feed was pruned past its cursor.
  gi.del('enrollment', A, { classId: C, userId: p2 });
  gi.put('membership', A, { orgId: A, userId: p3, role: 'member', status: 'active', source: 'roster' });
  const B = crypto.randomUUID();
  gi.link(B, 'Second Customer');
  gi.prune();
  gi.put('org', A, { id: A, parentId: null, rootId: A, kind: 'org', name: 'After Prune', status: 'active', version: 3 });
  gi.asked.length = 0;
  const sync = make();
  await sync.poll();
  assert.ok(gi.asked.includes('GET /api/v1/orgs/' + A) && gi.asked.includes('GET /api/v1/orgs/' + B), 'every root snapshotted');
  assert.equal(await count('gi_enrollment', 'user_id = $1', [p2]), 0);
  assert.equal(await count('gi_membership', 'user_id = $1', [p3]), 1);
  assert.equal((await one('SELECT name FROM gi_org WHERE id = $1', [B])).name, 'Second Customer');
  assert.equal((await one('SELECT name FROM gi_org WHERE id = $1', [A])).name, 'After Prune', 'and read on after the resync');
  assert.equal(Number((await one("SELECT value FROM gi_sync_state WHERE key = 'cursor'")).value), gi.seq);

  // A link ended in the feed drops the root.
  gi.unlink(B);
  await sync.poll();
  assert.equal(await count('gi_org', 'root_id = $1', [B]), 0);
});

test('reconcile repairs a corrupted row, deletes what the snapshot lacks and drops roots no longer linked', { skip }, async () => {
  const Z = crypto.randomUUID();
  await pool.query("UPDATE gi_org SET name = 'wrong', version = 99 WHERE id = $1", [A]);
  await pool.query("INSERT INTO gi_membership (root_id, org_id, user_id, role, status, source) VALUES ($1, $1, $2, 'admin', 'active', 'created')", [A, U]);
  await pool.query("INSERT INTO gi_org (id, root_id, kind, name) VALUES ($1, $1, 'org', 'Never linked')", [Z]);
  await pool.query("INSERT INTO gi_class (id, root_id, org_id, title) VALUES ($1, $2, $2, 'Stray')", [crypto.randomUUID(), Z]);
  await pool.query('DELETE FROM gi_member_role');
  await make().reconcile();
  const a = await one('SELECT name, version FROM gi_org WHERE id = $1', [A]);
  assert.equal(a.name, 'After Prune'); assert.equal(Number(a.version), 3);
  assert.equal(await count('gi_membership', 'user_id = $1', [U]), 0);
  assert.equal(await count('gi_org', 'root_id = $1', [Z]), 0);
  assert.equal(await count('gi_class', 'root_id = $1', [Z]), 0);
  assert.equal(await count('gi_member_role'), 1, 'a missing row is put back');
});

test('prefs: cached, served from the cache while GateIron is down, refreshed by the next poll after it returns', { skip }, async () => {
  const sync = make();
  gi.setPref(p1, NS + '.mail.digest', 'weekly');
  let v = await sync.prefs.get(p1);
  assert.equal(v.values[NS + '.mail.digest'].value, 'weekly');
  assert.equal((await one('SELECT etag FROM gi_pref_cache WHERE sub = $1', [p1])).etag, '"1"');

  // Fresh: answered from the copy with no request.
  gi.asked.length = 0;
  v = await sync.prefs.get(p1);
  assert.equal(gi.asked.length, 0);

  // A change at GateIron marks it stale at the next poll, which refreshes it.
  gi.setPref(p1, NS + '.mail.digest', 'off');
  await sync.poll();
  assert.equal((await one('SELECT body, stale FROM gi_pref_cache WHERE sub = $1', [p1])).body.values[NS + '.mail.digest'].value, 'off');

  // GateIron down: a change it made before going down marks the copy stale, and the copy is served.
  gi.setPref(p1, NS + '.mail.digest', 'daily');
  const pending = gi.seq;
  gi.down = true;
  await assert.rejects(sync.poll());
  await pool.query('UPDATE gi_pref_cache SET stale = true WHERE sub = $1', [p1]);
  v = await sync.prefs.get(p1);
  assert.equal(v.values[NS + '.mail.digest'].value, 'off', 'the cached value while GateIron is down');
  const kept = await sync.prefs.set(p1, { set: { [NS + '.mail.digest']: 'weekly' } });
  assert.deepEqual([kept.pending, kept.values[NS + '.mail.digest'].value], [true, 'weekly'], 'a write is kept until GateIron is back (GN-3238)');

  // Someone never seen, while down: the registry's defaults, ui and this product's keys only.
  const fresh = make();
  const d = await fresh.prefs.get(crypto.randomUUID());
  assert.deepEqual(Object.keys(d.values).sort(), ['nue.mail.digest', 'ui.theme']);
  assert.equal(d.values['ui.theme'].source, 'default');

  // Back: one poll sends the kept write, made after GateIron's 'daily', and brings the result in.
  gi.down = false;
  await sync.poll();
  assert.ok(gi.seq >= pending);
  assert.equal(gi.prefs.get(p1).values[NS + '.mail.digest'].value, 'weekly', 'the kept write reached GateIron');
  await sync.poll();
  assert.equal(Number((await one("SELECT value FROM gi_sync_state WHERE key = 'cursor'")).value), gi.seq);
  const row = await one('SELECT body, stale FROM gi_pref_cache WHERE sub = $1', [p1]);
  assert.equal(row.stale, false);
  assert.equal(row.body.values[NS + '.mail.digest'].value, 'weekly');
});

test('prefs.set writes through with If-Match and refreshes the copy; a stale version answers 412', { skip }, async () => {
  const sync = make();
  const v = await sync.prefs.set(p1, { set: { [NS + '.mail.digest']: 'weekly' } });
  assert.equal(v.values[NS + '.mail.digest'].value, 'weekly');
  assert.equal((await one('SELECT body FROM gi_pref_cache WHERE sub = $1', [p1])).body.values[NS + '.mail.digest'].value, 'weekly');
  gi.setPref(p1, 'ui.theme', 'dark');      // changed elsewhere; the copy has not heard
  await assert.rejects(sync.prefs.set(p1, { set: { 'ui.theme': 'light' } }), (e) => e.status === 412);
});

test('a root whose snapshot failed after its link is snapshotted at the next poll', { skip }, async () => {
  const D = crypto.randomUUID();
  gi.link(D, 'Third Customer');
  gi.put('membership', D, { orgId: D, userId: p2, role: 'member', status: 'active', source: 'roster' }, true);
  gi.snapFails.add(D);
  const sync = make();
  await assert.rejects(sync.poll());
  assert.equal(Number((await one("SELECT value FROM gi_sync_state WHERE key = 'cursor'")).value), gi.seq, 'the cursor passed the link');
  assert.deepEqual((await one("SELECT value FROM gi_sync_state WHERE key = 'awaiting'")).value, [D]);
  gi.snapFails.delete(D);
  await sync.poll();
  assert.equal(await count('gi_membership', 'root_id = $1 AND user_id = $2', [D, p2]), 1, 'the snapshot was taken');
  assert.deepEqual((await one("SELECT value FROM gi_sync_state WHERE key = 'awaiting'")).value, []);
});

test('prefs: a 403 drops the cached copy and answers the defaults', { skip }, async () => {
  const sync = make();
  gi.setPref(p2, NS + '.mail.digest', 'weekly');
  assert.equal((await sync.prefs.get(p2)).values[NS + '.mail.digest'].value, 'weekly');
  gi.answers.set(p2, 403);
  await pool.query('UPDATE gi_pref_cache SET stale = true WHERE sub = $1', [p2]);
  const v = await sync.prefs.get(p2);
  assert.equal(v.values[NS + '.mail.digest'].source, 'default');
  assert.equal(await count('gi_pref_cache', 'sub = $1', [p2]), 0);
  gi.answers.delete(p2);
});

test('refreshing stale prefs drops an entry GateIron refuses and goes on to the next', { skip }, async () => {
  const sync = make();
  const x = crypto.randomUUID();
  gi.setPref(x, NS + '.mail.digest', 'off');
  await sync.prefs.get(x);
  await sync.prefs.get(p1);
  gi.answers.set(x, 400);
  gi.setPref(p1, NS + '.mail.digest', 'weekly');
  await pool.query("UPDATE gi_pref_cache SET stale = true, fetched_at = now() - interval '1 hour' WHERE sub = $1", [x]);
  await sync.poll();
  assert.equal(await count('gi_pref_cache', 'sub = $1', [x]), 0, 'the refused entry is gone');
  const row = await one('SELECT body, stale FROM gi_pref_cache WHERE sub = $1', [p1]);
  assert.equal(row.stale, false);
  assert.equal(row.body.values[NS + '.mail.digest'].value, 'weekly', 'and the next was refreshed');
  gi.answers.delete(x);
});

test('prefs: a person joining an organization has their cached values fetched again at the next poll', { skip }, async () => {
  const sync = make();
  await sync.poll();
  await sync.prefs.get(p1);
  const R = crypto.randomUUID();
  gi.link(R, 'QA Join');
  await sync.poll();
  gi.asked.length = 0;
  gi.put('membership', R, { orgId: R, userId: p1, role: 'member', status: 'active', source: 'invite' });
  await sync.poll();
  assert.ok(gi.asked.some((a) => a.startsWith('GET /prefs/v1/subjects/user/' + p1)), 'fetched again: ' + gi.asked.join(', '));
});

test("prefs: an organization's default or lock moves the epoch, and a cached copy is revalidated at its next read", { skip }, async () => {
  const sync = make();
  await sync.poll();
  await sync.prefs.get(p1);
  gi.asked.length = 0;
  assert.equal((await sync.prefs.get(p1)).version != null, true);
  assert.equal(gi.asked.length, 0, 'fresh');
  gi.events.push({ seq: ++gi.seq, at: new Date().toISOString(), topic: 'pref', op: 'upsert', id: A + ':' + NS + '.mail.digest', rootId: A, userId: null, ns: NS, payload: {} });
  await sync.poll();
  assert.ok(Number((await one("SELECT value FROM gi_sync_state WHERE key = 'epoch'")).value) > 0);
  gi.asked.length = 0;
  await sync.prefs.get(p1);
  assert.deepEqual(gi.asked.filter((a) => a.startsWith('GET /prefs/v1/subjects')), ['GET /prefs/v1/subjects/user/' + p1 + '?ns=' + NS]);
});
