'use strict';
// gateiron-shared/prefs against a fake GateIron passed as `fetch`, over the in-memory store and a site's own.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPrefs, memoryStore } = require('gateiron-shared/prefs');

const NS = 'nhs';
const BASE = 'https://gi.example';

function fakeGateIron() {
  const st = { seq: 40, lo: 1, events: [], prefs: new Map(), down: false, asked: [], answers: new Map() };
  st.registry = { products: [{ ns: 'ui', keys: [{ key: 'ui.theme', default: 'light' }] }, { ns: NS, keys: [{ key: NS + '.sound', default: true }] },
    { ns: 'other', keys: [{ key: 'other.x', default: 1 }] }] };
  st.emit = (e) => { st.events.push(Object.assign({ seq: ++st.seq, at: new Date().toISOString(), rootId: null, userId: null, ns: null, payload: {} }, e)); };
  st.setPref = (sub, key, value, quiet, at) => {
    const p = st.prefs.get(sub) || { version: 0, values: {}, madeAt: {} };
    p.madeAt = p.madeAt || {};
    p.version++; p.values[key] = { value, source: 'yours', lockedBy: null }; p.madeAt[key] = at || new Date().toISOString();
    st.prefs.set(sub, p);
    if (!quiet) { st.emit({ topic: 'pref', op: 'upsert', id: sub + ':' + key, userId: sub, ns: key.split('.')[0], payload: { key, value } }); }
  };
  st.prune = () => { st.lo = st.seq + 1; st.events = []; };
  const send = (status, body, headers) => new Response(status === 304 || body === undefined ? null : JSON.stringify(body), { status, headers: Object.assign({ 'content-type': 'application/json' }, headers || {}) });
  st.fetch = async (url, init = {}) => {
    if (st.down) { throw new TypeError('fetch failed'); }
    const u = new URL(url);
    const method = init.method || 'GET';
    const h = init.headers || {};
    st.asked.push(method + ' ' + u.pathname + u.search + (h['if-none-match'] ? ' ~' + h['if-none-match'] : '') + (h['if-match'] ? ' =' + h['if-match'] : ''));
    assert.equal(h.authorization, 'Basic ' + Buffer.from('nhs-site:s3cret').toString('base64'));
    let m;
    if (u.pathname === '/api/v1/changes') {
      const after = Number(u.searchParams.get('after')); const limit = Number(u.searchParams.get('limit'));
      if (after < st.lo - 1 || after > st.seq) { return send(410, { error: 'gone', resync: true, next: st.seq }); }
      const events = st.events.filter((e) => e.seq > after).slice(0, limit);
      return send(200, { events, next: events.length === limit ? events[events.length - 1].seq : st.seq });
    }
    if (u.pathname === '/prefs/v1/registry') { return send(200, st.registry, { etag: '"r1"' }); }
    if ((m = /^\/prefs\/v1\/subjects\/user\/([^/]+)$/.exec(u.pathname))) {
      const sub = decodeURIComponent(m[1]);
      if (st.answers.has(sub)) { return send(st.answers.get(sub), { error: 'Refused.' }); }
      const p = st.prefs.get(sub);
      if (!p) { return send(404, { error: 'This person has not used this site.' }); }
      const etag = '"' + p.version + '"';
      if (method === 'GET') {
        if (h['if-none-match'] === etag) { return send(304, undefined, { etag }); }
        return send(200, { sub, ns: u.searchParams.get('ns'), org: u.searchParams.get('org'), version: p.version, values: p.values }, { etag });
      }
      if (method === 'PATCH') {
        if (h['if-match'] !== etag) { return send(412, { error: 'Changed since you read it.' }); }
        const body = JSON.parse(init.body);
        if (body.set && body.set[NS + '.locked']) { return send(409, { error: 'Locked.', key: NS + '.locked' }); }
        // A change carrying when it was made loses to GateIron's own later one (GN-3238).
        for (const [k, v] of Object.entries(body.set || {})) { if (!(body.at && ((p.madeAt || {})[k] || '') > body.at)) { st.setPref(sub, k, v, false, body.at); } }
        return send(200, { version: st.prefs.get(sub).version, ns: NS, values: st.prefs.get(sub).values });
      }
    }
    return send(404, { error: 'Not found.' });
  };
  return st;
}

const make = (gi, more) => createPrefs(Object.assign({ gateiron: BASE + '/', clientId: 'nhs-site', clientSecret: 's3cret', ns: NS, fetch: (u, i) => gi.fetch(u, i), log: () => {} }, more));
const subjectAsks = (gi) => gi.asked.filter((a) => a.includes('/prefs/v1/subjects/'));

test('requires its options and a store with get and set', () => {
  assert.throws(() => createPrefs({ gateiron: BASE, clientId: 'a', clientSecret: 'b' }), /ns is required/);
  assert.throws(() => createPrefs({ gateiron: BASE, clientId: 'a', clientSecret: 'b', ns: NS, store: { get: async () => null } }), /store.set is required/);
});

test('a first poll starts at the top of the feed, then reads on from its cursor', async () => {
  const gi = fakeGateIron();
  const store = memoryStore();
  const p = make(gi, { store });
  await p.poll();
  assert.match(gi.asked[0], /^GET \/api\/v1\/changes\?after=999999999999999999&limit=500$/);
  assert.equal(await store.get('cursor'), gi.seq);
  gi.asked.length = 0;
  await p.poll();
  assert.equal(gi.asked[0], 'GET /api/v1/changes?after=' + gi.seq + '&limit=500');
});

test('a fresh entry answers from the store with no request', async () => {
  const gi = fakeGateIron();
  const p = make(gi);
  await p.poll();
  gi.setPref('u1', NS + '.sound', false, true);
  const first = await p.prefs.get('u1');
  assert.equal(first.values[NS + '.sound'].value, false);
  gi.asked.length = 0;
  assert.deepEqual(await p.prefs.get('u1'), first);
  assert.equal(gi.asked.length, 0);
});

test("a person's pref event marks their entry stale: the next poll refreshes it, and a 304 keeps the body", async () => {
  const gi = fakeGateIron();
  const store = memoryStore();
  const p = make(gi, { store });
  await p.poll();
  gi.setPref('u1', NS + '.sound', false, true);
  await p.prefs.get('u1');
  await p.prefs.get('u1', { org: 'o1' });

  gi.setPref('u1', NS + '.sound', true);
  await p.poll();
  const entries = await store.get('p:u1');
  assert.deepEqual(Object.keys(entries).sort(), ['', 'o1']);
  assert.equal(entries[''].stale, false);
  assert.equal(entries[''].body.values[NS + '.sound'].value, true, 'refreshed by the poll');
  assert.equal(entries.o1.etag, '"2"');

  // Marked stale with nothing changed at GateIron: revalidated with If-None-Match, a 304.
  gi.emit({ topic: 'membership', op: 'upsert', id: 'o1:u1', rootId: 'o1', payload: { orgId: 'o1', userId: 'u1' } });
  gi.emit({ topic: 'class', op: 'upsert', id: 'c1', rootId: 'o1', userId: 'u2', payload: {} });
  gi.asked.length = 0;
  await p.poll();
  assert.deepEqual(subjectAsks(gi).sort(), ['GET /prefs/v1/subjects/user/u1?ns=nhs ~"2"', 'GET /prefs/v1/subjects/user/u1?ns=nhs&org=o1 ~"2"']);
  assert.equal((await store.get('p:u1'))[''].body.values[NS + '.sound'].value, true);
  assert.equal(await store.get('p:u2'), null, 'another topic is ignored');
});

test("an organization's default or lock moves the epoch; an entry fetched before it is revalidated on its next read", async () => {
  const gi = fakeGateIron();
  const store = memoryStore();
  const p = make(gi, { store });
  await p.poll();
  gi.setPref('u1', NS + '.sound', false, true);
  await p.prefs.get('u1', { org: 'o1' });
  gi.emit({ topic: 'pref', op: 'upsert', id: 'o1:' + NS + '.sound', rootId: 'o1', ns: NS, payload: { key: NS + '.sound' } });
  gi.asked.length = 0;
  await p.poll();
  assert.ok(await store.get('epoch') > 0);
  assert.deepEqual(subjectAsks(gi), [], 'not refreshed by the poll');
  const v = await p.prefs.get('u1', { org: 'o1' });
  assert.equal(v.values[NS + '.sound'].value, false);
  assert.deepEqual(subjectAsks(gi), ['GET /prefs/v1/subjects/user/u1?ns=nhs&org=o1 ~"1"']);
  gi.asked.length = 0;
  await p.prefs.get('u1', { org: 'o1' });
  assert.deepEqual(subjectAsks(gi), [], 'fresh again after the 304');
});

test('a 410 sets the cursor to its next and moves the epoch', async () => {
  const gi = fakeGateIron();
  const store = memoryStore();
  const p = make(gi, { store });
  await p.poll();
  gi.setPref('u1', NS + '.sound', false, true);
  await p.prefs.get('u1');
  const before = await store.get('epoch');
  await store.set('cursor', 3);
  gi.prune();
  gi.setPref('u9', NS + '.sound', true);
  gi.asked.length = 0;
  await p.poll();
  assert.equal(gi.asked[0], 'GET /api/v1/changes?after=3&limit=500');
  assert.equal(await store.get('cursor'), gi.seq);
  assert.ok(await store.get('epoch') > before);
  gi.asked.length = 0;
  await p.prefs.get('u1');
  assert.deepEqual(subjectAsks(gi), ['GET /prefs/v1/subjects/user/u1?ns=nhs ~"1"'], 'revalidated after the resync');
});

test('GateIron unreachable: the stored body answers, and someone never seen gets the registry defaults', async () => {
  const gi = fakeGateIron();
  const store = memoryStore();
  const p = make(gi, { store });
  await p.poll();
  gi.setPref('u1', NS + '.sound', false, true);
  await p.prefs.get('u1');
  gi.setPref('u1', NS + '.sound', true);
  gi.down = true;
  await assert.rejects(p.poll());
  const e = await store.get('p:u1'); e[''].stale = true; await store.set('p:u1', e);
  assert.equal((await p.prefs.get('u1')).values[NS + '.sound'].value, false, 'the stored body');
  assert.equal((await p.prefs.set('u1', { set: { [NS + '.sound']: true } })).pending, true, 'a set is kept for later (GN-3238)');

  // A restart while still down: the registry comes from the store.
  const again = make(gi, { store });
  const d = await again.prefs.get('stranger');
  assert.deepEqual(Object.keys(d.values).sort(), [NS + '.sound', 'ui.theme']);
  assert.equal(d.values['ui.theme'].source, 'default');
});

test('a 404 or 403 drops the entry and answers the defaults', async () => {
  const gi = fakeGateIron();
  const store = memoryStore();
  const p = make(gi, { store });
  gi.setPref('u1', NS + '.sound', false, true);
  await p.prefs.get('u1');
  gi.answers.set('u1', 403);
  const e = await store.get('p:u1'); e[''].stale = true; await store.set('p:u1', e);
  const d = await p.prefs.get('u1');
  assert.equal(d.values[NS + '.sound'].source, 'default');
  assert.equal(d.unknown, true, 'marked unknown');
  assert.deepEqual(await store.get('p:u1'), {});
  const nobody = await p.prefs.get('nobody');
  assert.equal(nobody.values['ui.theme'].value, 'light');
  assert.equal(nobody.unknown, true);
  gi.setPref('u9', NS + '.sound', true, true);
  assert.equal((await p.prefs.get('u9')).unknown, undefined, 'a known person is not marked');
});

test('set writes through with If-Match; 412 marks the entry stale, and 409 carries the body', async () => {
  const gi = fakeGateIron();
  const store = memoryStore();
  const p = make(gi, { store });
  gi.setPref('u1', NS + '.sound', false, true);
  const v = await p.prefs.set('u1', { set: { [NS + '.sound']: true } });
  assert.equal(v.values[NS + '.sound'].value, true);
  assert.ok(gi.asked.includes('PATCH /prefs/v1/subjects/user/u1?ns=nhs ="1"'));
  assert.equal((await store.get('p:u1'))[''].etag, '"2"');

  gi.setPref('u1', 'ui.theme', 'dark', true);   // changed elsewhere; the store has not heard
  await assert.rejects(p.prefs.set('u1', { set: { 'ui.theme': 'light' } }), (e) => e.status === 412);
  assert.equal((await store.get('p:u1'))[''].stale, true);
  assert.equal((await p.prefs.get('u1')).values['ui.theme'].value, 'dark', 'the next read revalidates');

  await assert.rejects(p.prefs.set('u1', { set: { [NS + '.locked']: 1 } }), (e) => e.status === 409 && e.body.key === NS + '.locked');
});

test('a refresh that GateIron refuses drops that entry and goes on; unreachable ends the round', async () => {
  const gi = fakeGateIron();
  const store = memoryStore();
  const p = make(gi, { store });
  await p.poll();
  gi.setPref('u1', NS + '.sound', false, true);
  gi.setPref('u2', NS + '.sound', false, true);
  await p.prefs.get('u1');
  await p.prefs.get('u2');
  gi.answers.set('u1', 400);
  gi.setPref('u1', NS + '.sound', true);
  gi.setPref('u2', NS + '.sound', true);
  await p.poll();
  assert.deepEqual(await store.get('p:u1'), {});
  assert.equal((await store.get('p:u2'))[''].body.values[NS + '.sound'].value, true);
});

test('the ping handler answers 204 and reads the feed', async () => {
  const gi = fakeGateIron();
  const p = make(gi);
  let status = 0;
  p.pingHandler({}, { status(s) { status = s; return this; }, end() {} });
  assert.equal(status, 204);
  await p.poll();
  assert.ok(gi.asked.some((a) => a.startsWith('GET /api/v1/changes')));
  await p.stop();
});

test('a change set while GateIron is unreachable is kept, answered, and sent on reconnect; a later change at GateIron wins (GN-3238)', async () => {
  const gi = fakeGateIron();
  gi.setPref('u1', NS + '.volume', 50, true);
  gi.setPref('u1', NS + '.speed', 1, true);
  const p = make(gi);
  await p.prefs.get('u1');
  gi.down = true;
  const a = await p.prefs.set('u1', { set: { [NS + '.volume']: 20 } });
  assert.equal(a.pending, true);
  assert.equal(a.values[NS + '.volume'].value, 20, 'the answer has the kept change');
  await p.prefs.set('u1', { set: { [NS + '.speed']: 2 } });
  assert.equal((await p.prefs.get('u1')).values[NS + '.volume'].value, 20, 'get() answers it while GateIron is down');
  await new Promise((r) => setTimeout(r, 5));
  // Meanwhile the person changes speed at GateIron, after their offline change.
  gi.down = false;
  gi.setPref('u1', NS + '.speed', 3);
  await p.poll();
  assert.equal(gi.prefs.get('u1').values[NS + '.volume'].value, 20, 'the kept change reached GateIron');
  assert.equal(gi.prefs.get('u1').values[NS + '.speed'].value, 3, 'GateIron kept its later change of speed');
  const after = await p.prefs.get('u1');
  assert.deepEqual([after.pending, after.values[NS + '.volume'].value, after.values[NS + '.speed'].value], [undefined, 20, 3]);
});

test('a kept change goes first when the next set reaches GateIron, and one GateIron refuses is dropped', async () => {
  const gi = fakeGateIron();
  gi.setPref('u2', NS + '.volume', 50, true);
  const p = make(gi);
  await p.prefs.get('u2');
  gi.down = true;
  await p.prefs.set('u2', { set: { [NS + '.locked']: true } });
  await p.prefs.set('u2', { set: { [NS + '.volume']: 10 } });
  gi.down = false;
  const r = await p.prefs.set('u2', { set: { [NS + '.volume']: 30 } });
  assert.equal(r.values[NS + '.volume'].value, 30, 'the new change, sent after the kept one, stands');
  assert.equal(r.pending, undefined, 'nothing is left kept, the locked one dropped');
});

test('a change kept while a flush is sending survives it (GN-3238 QA)', async () => {
  const gi = fakeGateIron();
  gi.setPref('u3', NS + '.volume', 50, true);
  const store = memoryStore();
  const p = make(gi, { store });
  await p.prefs.get('u3');
  gi.down = true;
  await p.prefs.set('u3', { set: { [NS + '.volume']: 10 } });
  gi.down = false;
  // GateIron answers slowly; a second change is kept, by an outage on its own request, while the poll sends the first.
  const fetch0 = gi.fetch;
  let cut = false;
  gi.fetch = async (url, init) => {
    if (cut && String(url).includes('/subjects/')) { throw new TypeError('fetch failed'); }
    await new Promise((r) => setTimeout(r, 20));
    return fetch0(url, init);
  };
  const polling = p.poll();
  await new Promise((r) => setTimeout(r, 30));
  cut = true;
  const kept = await p.prefs.set('u3', { set: { [NS + '.speed']: 4 } });
  cut = false;
  assert.equal(kept.pending, true);
  await polling.catch(() => {});
  gi.fetch = fetch0;
  assert.ok(((await store.get('q:u3')) || {})['']?.[NS + '.speed'], 'the second change is still kept: ' + JSON.stringify(await store.get('q:u3')));
  assert.deepEqual(await store.get('pending'), ['u3']);
  await p.poll();
  assert.equal(gi.prefs.get('u3').values[NS + '.speed'].value, 4, 'and sent at the next poll');
  assert.equal(await store.get('q:u3'), null);
});

test('a set for a person GateIron will not answer for throws; a 401 keeps the change, cached or not (GN-3238 QA)', async () => {
  const gi = fakeGateIron();
  const p = make(gi);
  gi.answers.set('u4', 403);
  await assert.rejects(p.prefs.set('u4', { set: { [NS + '.volume']: 5 } }), (e) => e.status === 404);
  gi.answers.set('u4', 401);
  assert.equal((await p.prefs.set('u4', { set: { [NS + '.volume']: 5 } })).pending, true, 'not cached: kept');
  gi.setPref('u5', NS + '.volume', 1, true);
  await p.prefs.get('u5');
  gi.answers.set('u5', 401);
  assert.equal((await p.prefs.set('u5', { set: { [NS + '.volume']: 5 } })).pending, true, 'cached: kept too');
});

test('a kept change whose version keeps moving stays kept (GN-3238 QA)', async () => {
  const gi = fakeGateIron();
  gi.setPref('u6', NS + '.volume', 50, true);
  const store = memoryStore();
  const p = make(gi, { store });
  await p.prefs.get('u6');
  gi.down = true;
  await p.prefs.set('u6', { set: { [NS + '.volume']: 10 } });
  gi.down = false;
  const fetch0 = gi.fetch;
  gi.fetch = async (url, init) => (init && init.method === 'PATCH' ? new Response(JSON.stringify({ error: 'Changed.' }), { status: 412 }) : fetch0(url, init));
  await p.poll();
  assert.ok((await store.get('q:u6'))[''][NS + '.volume'], 'still kept after two 412s');
  gi.fetch = fetch0;
  await p.poll();
  assert.equal(gi.prefs.get('u6').values[NS + '.volume'].value, 10);
});
