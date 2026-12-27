'use strict';
// gateiron-shared/agents against a stand-in GateIron that signs real RS256 tokens, with the official MCP client in
// both protocol eras.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Client, StreamableHTTPClientTransport } = require('@modelcontextprotocol/client');
const { createAgents, ToolError } = require('../agents');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const KID = 'k1';
let gi = '';           // the stand-in GateIron's origin
let site = '';         // the site's origin
const feed = [];       // agent events
const usedReports = [];
const agents = new Map();
let force410 = false;  // every feed read answers 410
let feedReads = 0;
const changed = [];    // what onChange heard

const jwt = (claims, typ, key = privateKey, kid = KID) => {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = enc({ alg: 'RS256', kid, typ });
  const body = enc(Object.assign({ iss: gi + '/oauth', iat: now, exp: now + 3600, jti: crypto.randomUUID() }, claims));
  return head + '.' + body + '.' + crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), key).toString('base64url');
};
const newKey = () => { const b = crypto.randomBytes(32).toString('base64url'); return 'gia_' + b + zlib.crc32(b).toString(16).padStart(8, '0'); };
const hash = (k) => crypto.createHash('sha256').update(k).digest('hex');
const agent = (id, o) => Object.assign({ id, scope: { key: 'org1', kind: 'org', short: 'Org' }, maker: 'sub-ada', name: 'Staff', serverName: 'TST_Org_Staff',
  level: 'read', gen: 1, via: 'file', clientName: null, createdAt: new Date().toISOString(), removedAt: null, keyHash: null }, o);

const giServer = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (s, b) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
  if (u.pathname === '/oauth/jwks') { return send(200, { keys: [Object.assign(publicKey.export({ format: 'jwk' }), { kid: KID, use: 'sig', alg: 'RS256' })] }); }
  if (req.headers.authorization !== 'Basic ' + Buffer.from('tst:secret').toString('base64')) { return send(401, { error: 'no' }); }
  if (u.pathname === '/api/v1/changes') {
    feedReads++;
    const after = u.searchParams.get('after');
    if (force410 || after.length > 10) { return send(410, { resync: true, next: feed.length }); }
    const events = feed.slice(Number(after));
    return send(200, { events, next: feed.length });
  }
  if (u.pathname === '/api/v1/agents' && req.method === 'GET') { return send(200, { agents: [...agents.values()] }); }
  if (u.pathname === '/api/v1/agents/used') {
    let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { usedReports.push(JSON.parse(b)); send(200, { updated: 1 }); });
    return undefined;
  }
  return send(404, { error: 'none' });
});
/** Changes an agent at GateIron: the copy, then the feed. */
const change = (a) => { agents.set(a.id, a); feed.push({ seq: feed.length + 1, topic: 'agent', op: 'upsert', id: a.id, ns: 'tst', payload: a }); };

const readKey = newKey();
const writeKey = newKey();
agents.set('a-read', agent('a-read', { keyHash: hash(readKey) }));
agents.set('a-write', agent('a-write', { level: 'write', keyHash: hash(writeKey) }));
agents.set('a-app', agent('a-app', { via: 'app', clientName: 'Claude', gen: 3 }));
agents.set('a-other', agent('a-other', { scope: { key: 'org2', kind: 'org', short: 'Two' }, keyHash: null }));

let kit;
const calls = [];
const seen = [];      // each MCP request's protocol version header, or 'none'
const siteServer = http.createServer((req, res) => {
  if (req.url.startsWith('/_api/mcp/')) { seen.push(req.headers['mcp-protocol-version'] || 'none'); }
  kit.handler(req, res, () => { res.writeHead(404); res.end('site'); });
});

test.before(async () => {
  await new Promise((r) => giServer.listen(0, '127.0.0.1', r));
  gi = 'http://127.0.0.1:' + giServer.address().port;
  await new Promise((r) => siteServer.listen(0, '127.0.0.1', r));
  site = 'http://127.0.0.1:' + siteServer.address().port;
  kit = createAgents({
    gateiron: gi, clientId: 'tst', clientSecret: 'secret', mcp: site + '/_api/mcp/{scope}', siteApi: site + '/gateiron',
    name: 'Test Site', version: '1.0.0', levels: ['read', 'write'], docs: false, log: () => {}, onChange: (a) => changed.push(a),
    grantable: async (sub) => ({ scopes: [{ key: 'org1', kind: 'org', short: 'Org', name: 'Org', levels: sub === 'sub-ada' ? ['read', 'write'] : [], admin: false }] }),
    tools: [
      { name: 'whoami', title: 'Who Am I', description: 'The caller.', readOnly: true, run: (args, c) => { calls.push(c); return { sub: c.sub, level: c.level, scope: c.scope, agent: c.agent.id }; },
        output: { type: 'object', properties: { sub: { type: 'string' }, level: { type: 'string' }, scope: { type: 'string' }, agent: { type: 'string' } } } },
      { name: 'add_note', title: 'Add Note', description: 'Adds a note.', level: 'write', input: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
        run: (args) => { if (args.text === 'no') { throw new ToolError('Notes cannot say no.'); } if (args.text === 'boom') { throw new Error('db down'); } return 'Added: ' + args.text; } },
    ],
  });
});
test.after(async () => { await kit.stop(); giServer.close(); siteServer.close(); });

const connect = async (token, { scope = 'org1', modern = false } = {}) => {
  const c = new Client({ name: 'test', version: '1' }, modern ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {});
  await c.connect(new StreamableHTTPClientTransport(new URL(site + '/_api/mcp/' + scope), { requestInit: { headers: { authorization: 'Bearer ' + token } } }));
  return c;
};
const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientInfo': { name: 't', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} };
const listen = (key, signal) => fetch(site + '/_api/mcp/org1', { method: 'POST', signal, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream',
  authorization: 'Bearer ' + key, 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'subscriptions/listen' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'subscriptions/listen', params: { _meta: META, notifications: { toolsListChanged: true } } }) });
const post = (path, headers, body) => fetch(site + path, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, headers), body: JSON.stringify(body || {}) });

test('each scope address serves its protected resource metadata, naming GateIron', async () => {
  const r = await fetch(site + '/.well-known/oauth-protected-resource/_api/mcp/org1');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { resource: site + '/_api/mcp/org1', authorization_servers: [gi + '/oauth'], scopes_supported: ['agent'], bearer_methods_supported: ['header'], resource_name: 'Test Site' });
  assert.equal((await fetch(site + '/elsewhere')).status, 404, 'anything else goes to the site');
});

test('a call without a key gets 401 naming the metadata; a bad key, a key of another scope, or a foreign Origin is refused', async () => {
  let r = await post('/_api/mcp/org1', {}, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(r.status, 401);
  assert.equal(r.headers.get('www-authenticate'), 'Bearer resource_metadata="' + site + '/.well-known/oauth-protected-resource/_api/mcp/org1", scope="agent"');
  const bad = readKey.slice(0, -1) + (readKey.endsWith('0') ? '1' : '0');
  r = await post('/_api/mcp/org1', { authorization: 'Bearer ' + bad }, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(r.status, 401, 'a mistyped key fails its checksum');
  assert.match(r.headers.get('www-authenticate'), /error="invalid_token"/);
  r = await post('/_api/mcp/org2', { authorization: 'Bearer ' + readKey }, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(r.status, 401, 'a key works only at its own scope\'s address');
  r = await post('/_api/mcp/org1', { authorization: 'Bearer ' + readKey, origin: 'https://evil.example' }, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(r.status, 403);
});

test('the legacy handshake: a read agent sees the read tools and acts as its maker', async () => {
  seen.length = 0;
  const c = await connect(readKey);
  const tools = (await c.listTools()).tools;
  assert.deepEqual(tools.map((t) => t.name), ['whoami']);
  assert.equal(tools[0].annotations.readOnlyHint, true);
  const r = await c.callTool({ name: 'whoami', arguments: {} });
  assert.deepEqual(r.structuredContent, { sub: 'sub-ada', level: 'read', scope: 'org1', agent: 'a-read' });
  await c.close();
  assert.equal(seen[0], 'none', 'it opened with initialize, which carries no version header');
  assert.ok(seen.slice(1).every((v) => /^2025-/.test(v)), 'then a 2025 revision: ' + seen.join(' '));
});

test('the 2026-07-28 era: an app\'s token at its address, at its gen; another address, an old gen or a forged token fails', async () => {
  const token = jwt({ aud: site + '/_api/mcp/org1', sub: 'sub-ada', agent: 'a-app', gen: 3, client_id: 'https://claude.ai/x', scope: 'agent' }, 'at+jwt');
  seen.length = 0;
  const c = await connect(token, { modern: true });
  const r = await c.callTool({ name: 'whoami', arguments: {} });
  assert.ok(seen.length && seen.every((v) => v === '2026-07-28'), 'every request at 2026-07-28: ' + seen.join(' '));
  assert.equal(r.structuredContent.agent, 'a-app');
  await c.close();
  const tries = {
    'another address': jwt({ aud: site + '/_api/mcp/org2', sub: 'sub-ada', agent: 'a-app', gen: 3 }, 'at+jwt'),
    'an old gen': jwt({ aud: site + '/_api/mcp/org1', sub: 'sub-ada', agent: 'a-app', gen: 2 }, 'at+jwt'),
    'another signer': jwt({ aud: site + '/_api/mcp/org1', sub: 'sub-ada', agent: 'a-app', gen: 3 }, 'at+jwt', crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey),
    'a site query': jwt({ aud: site + '/_api/mcp/org1', sub: 'sub-ada', agent: 'a-app', gen: 3 }, 'site-query+jwt'),
    'expired': jwt({ aud: site + '/_api/mcp/org1', sub: 'sub-ada', agent: 'a-app', gen: 3, exp: Math.floor(Date.now() / 1000) - 120 }, 'at+jwt'),
  };
  for (const [what, t] of Object.entries(tries)) {
    const res = await post('/_api/mcp/org1', { authorization: 'Bearer ' + t }, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    assert.equal(res.status, 401, what);
  }
});

test('a write agent sees write tools; a ToolError reaches the agent, any other failure is logged and named only', async () => {
  const c = await connect(writeKey, { modern: true });
  assert.deepEqual((await c.listTools()).tools.map((t) => t.name).sort(), ['add_note', 'whoami']);
  assert.deepEqual((await c.callTool({ name: 'add_note', arguments: { text: 'hi' } })).content, [{ type: 'text', text: 'Added: hi' }]);
  let r = await c.callTool({ name: 'add_note', arguments: { text: 'no' } });
  assert.equal(r.isError, true);
  assert.equal(r.content[0].text, 'Notes cannot say no.');
  r = await c.callTool({ name: 'add_note', arguments: { text: 'boom' } });
  assert.equal(r.content[0].text, 'add_note failed.');
  await c.close();
  const ro = await connect(readKey);
  r = await ro.callTool({ name: 'add_note', arguments: { text: 'hi' } }).catch((e) => ({ thrown: e }));
  assert.ok(r.thrown || r.isError, 'a read agent cannot call a write tool');
  await ro.close();
});

test('the feed: a level change applies at the next read, a removal ends the key at once after a ping', async () => {
  change(Object.assign({}, agents.get('a-read'), { level: 'write' }));
  await kit.poll();
  let c = await connect(readKey);
  assert.ok((await c.listTools()).tools.some((t) => t.name === 'add_note'), 'now at write');
  await c.close();
  change(Object.assign({}, agents.get('a-read'), { removedAt: new Date().toISOString() }));
  kit.ping();
  await kit.poll();
  const r = await post('/_api/mcp/org1', { authorization: 'Bearer ' + readKey }, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(r.status, 401);
  assert.ok(!kit.list().some((a) => a.id === 'a-read'));
});

test('GateIron asks who may give what with a signed question; anything else is refused', async () => {
  const q = jwt({ aud: 'tst', sub: 'sub-ada', purpose: 'agents.grantable', exp: Math.floor(Date.now() / 1000) + 60 }, 'site-query+jwt');
  let r = await post('/gateiron/agents/grantable', { authorization: 'Bearer ' + q });
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).scopes[0].levels, ['read', 'write']);
  r = await post('/gateiron/agents/grantable', { authorization: 'Bearer ' + jwt({ aud: 'other', sub: 'sub-ada', purpose: 'agents.grantable' }, 'site-query+jwt') });
  assert.equal(r.status, 401, 'another site\'s question');
  r = await post('/gateiron/agents/grantable', { authorization: 'Bearer ' + jwt({ aud: 'tst', sub: 'sub-ada', purpose: 'other' }, 'site-query+jwt') });
  assert.equal(r.status, 401, 'another purpose');
});

test('check(req): a site route takes the same key or token as the MCP endpoint, and counts it as used (GN-3239)', async () => {
  const at = (bearer) => ({ headers: bearer ? { authorization: 'Bearer ' + bearer } : {} });
  const token = jwt({ aud: site + '/_api/mcp/org1', sub: 'sub-ada', agent: 'a-app', gen: 3 }, 'at+jwt');
  const byKey = await kit.check(at(writeKey));
  assert.deepEqual([byKey.agent.id, byKey.sub, byKey.level, byKey.scope], ['a-write', 'sub-ada', 'write', 'org1']);
  const byToken = await kit.check(at(token));
  assert.deepEqual([byToken.agent.id, byToken.level, byToken.scope], ['a-app', 'read', 'org1']);
  assert.equal((await kit.check(at(token), 'org1')).agent.id, 'a-app', 'a scope named by the route');
  assert.equal(await kit.check(at(token), 'org2'), null, 'another scope');
  assert.equal(await kit.check(at(writeKey), 'org2'), null, 'a key at another scope');
  assert.equal(await kit.check(at(null)), null, 'no bearer');
  assert.equal(await kit.check(at(newKey())), null, 'an unknown key');
  assert.equal(await kit.check(at('not.a.token')), null, 'garbage');
  assert.equal(await kit.check(at(jwt({ aud: site + '/_api/mcp/org2', agent: 'a-app', gen: 3 }, 'at+jwt'))), null, 'a token for another address');
  assert.equal(await kit.check(at(jwt({ aud: site + '/_api/mcp/org1', agent: 'a-app', gen: 2 }, 'at+jwt'))), null, 'an old gen');
  usedReports.length = 0;
  await kit.sendUsed();
  assert.ok(usedReports[0].agents.some((a) => a.id === 'a-app'), 'Last Used');
});

test('Last Used goes to GateIron in one report', async () => {
  usedReports.length = 0;
  await kit.check({ headers: { authorization: 'Bearer ' + writeKey } });
  await kit.sendUsed();
  assert.equal(usedReports.length, 1);
  assert.ok(usedReports[0].agents.some((a) => a.id === 'a-write' && !Number.isNaN(Date.parse(a.at))));
  await kit.sendUsed();
  assert.equal(usedReports.length, 1, 'nothing new, nothing sent');
});

test('no stream is held: tools.listChanged is not offered, and a listen or a GET is refused at once', async () => {
  const c = new Client({ name: 'test', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } }, listChanged: { tools: { onChanged: () => {} } } });
  const t0 = Date.now();
  await c.connect(new StreamableHTTPClientTransport(new URL(site + '/_api/mcp/org1'), { requestInit: { headers: { authorization: 'Bearer ' + writeKey } } }), { timeout: 5000 });
  assert.ok(Date.now() - t0 < 2000, 'a client that listens for tool changes connects at once: ' + (Date.now() - t0) + ' ms');
  assert.notEqual(c.getServerCapabilities().tools.listChanged, true);
  assert.ok((await c.listTools()).tools.length, 'and lists the tools');
  await c.close();
  const r = await listen(writeKey, AbortSignal.timeout(3000));
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'Method not found' } });
  const unknown = await fetch(site + '/_api/mcp/org1', { method: 'POST', signal: AbortSignal.timeout(3000), headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream',
    authorization: 'Bearer ' + writeKey, 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'no/such' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'no/such', params: { _meta: META } }) });
  assert.equal(unknown.status, r.status, 'the status the SDK gives any unknown method');
  await unknown.text();
  const g = await fetch(site + '/_api/mcp/org1', { signal: AbortSignal.timeout(3000), headers: { accept: 'text/event-stream', authorization: 'Bearer ' + writeKey } });
  assert.equal(g.status, 405);
  await g.text();
});

test('an address the site\'s router would not take as the MCP path goes to the site', async () => {
  for (const path of ['/_api/x/../mcp/org1', '//evil/_api/mcp/org1', '/.well-known/oauth-protected-resource/_api/x/../mcp/org1']) {
    const res = await new Promise((resolve) => {
      const q = http.request(site + '/', { method: path.startsWith('/.well') ? 'GET' : 'POST', path, headers: { authorization: 'Bearer ' + writeKey, 'content-type': 'application/json' } }, resolve);
      q.end('{}');
    });
    let body = ''; for await (const c of res) { body += c; }
    assert.equal(body, 'site', path);
  }
});

test('a resync that finds an agent gone tells onChange it was removed; a feed that keeps answering 410 stops', async () => {
  agents.delete('a-other');
  changed.length = 0;
  force410 = true;
  feedReads = 0;
  await assert.rejects(kit.poll());
  force410 = false;
  assert.ok(feedReads <= 4, 'one resync, then an error: ' + feedReads + ' reads');
  const gone = changed.filter((a) => a.id === 'a-other');
  assert.ok(gone.length && gone[gone.length - 1].removedAt, 'onChange heard the removal');
  assert.ok(!kit.list().some((a) => a.id === 'a-other'));
});

test('while GateIron cannot be reached, a good key or token gets 503, not a sign-in challenge', async () => {
  const down = createAgents({ gateiron: 'http://127.0.0.1:1', clientId: 'tst', clientSecret: 'secret', mcp: site + '/_api/mcp/{scope}', siteApi: site + '/gateiron',
    name: 'Down', version: '1', levels: ['read'], log: () => {}, grantable: async () => ({ scopes: [] }), tools: [{ name: 'x', title: 'X', description: 'x', readOnly: true, run: () => 'x' }] });
  const srv = http.createServer((req, res) => down.handler(req, res));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const at = 'http://127.0.0.1:' + srv.address().port;
  try {
    const r = await fetch(at + '/_api/mcp/org1', { method: 'POST', headers: { authorization: 'Bearer ' + writeKey, 'content-type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 503);
    assert.equal(r.headers.get('retry-after'), '30');
    assert.equal(r.headers.get('www-authenticate'), null);
  } finally { await down.stop(); srv.close(); }
});

/** A second kit on its own port, sharing the stand-in GateIron, for the tests of what createAgents is given. */
const mini = async (o) => {
  const k = createAgents(Object.assign({ gateiron: gi, clientId: 'tst', clientSecret: 'secret', mcp: 'http://127.0.0.1:0/_api/mcp/{scope}', siteApi: 'http://127.0.0.1:0/gateiron',
    name: 'Mini', version: '1', levels: ['read', 'write'], docs: false, log: () => {}, grantable: async () => ({ scopes: [] }) }, o));
  const srv = http.createServer((req, res) => k.handler(req, res));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const at = 'http://127.0.0.1:' + srv.address().port;
  return { at, close: async () => { await k.stop(); srv.close(); },
    connect: async (key, scope, modern) => {
      const c = new Client({ name: 'test', version: '1' }, modern ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {});
      await c.connect(new StreamableHTTPClientTransport(new URL(at + '/_api/mcp/' + scope), { requestInit: { headers: { authorization: 'Bearer ' + key } } }));
      return c;
    } };
};
/** A raw 2026-07-28 server/discover's result. */
const discover = async (at, key, scope) => {
  const r = await fetch(at + '/_api/mcp/' + scope, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream',
    authorization: 'Bearer ' + key, 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'server/discover' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: META } }) });
  const text = await r.text();
  const line = r.headers.get('content-type').startsWith('text/event-stream') ? text.split('\n').find((l) => l.startsWith('data:')).slice(5) : text;
  return JSON.parse(line).result;
};

test('tools and instructions as functions of the caller: each scope sees its own list and words, level-filtered after', async () => {
  const k1 = newKey(); const k2 = newKey();
  agents.set('a-fn1', agent('a-fn1', { keyHash: hash(k1) }));
  agents.set('a-fn2', agent('a-fn2', { scope: { key: 'org2', kind: 'org', short: 'Two' }, level: 'write', keyHash: hash(k2) }));
  const heard = [];
  const tool = (name, level) => ({ name, title: name, description: name, level, readOnly: !level, run: (a, c) => name + ' for ' + c.scope });
  const m = await mini({
    tools: async (c) => { heard.push(c); return c.scope === 'org1' ? [tool('one_read'), tool('one_write', 'write')] : [tool('two_read'), tool('two_write', 'write')]; },
    instructions: async (c) => 'Instructions for ' + c.scope + ' at ' + c.level + '.',
  });
  try {
    let c = await m.connect(k1, 'org1');
    assert.equal(c.getInstructions(), 'Instructions for org1 at read.', 'initialize carries them');
    assert.deepEqual((await c.listTools()).tools.map((t) => t.name), ['one_read'], 'the write tool the function gave is filtered out at read');
    assert.deepEqual((await c.callTool({ name: 'one_read', arguments: {} })).content, [{ type: 'text', text: 'one_read for org1' }]);
    for (const name of ['one_write', 'two_read']) {
      const r = await c.callTool({ name, arguments: {} }).catch((e) => ({ thrown: e }));
      assert.ok(r.thrown ? /not found/.test(r.thrown.message) : r.isError, name + ' is unknown to this caller');
    }
    await c.close();
    const last = heard[heard.length - 1];
    assert.deepEqual({ sub: last.sub, level: last.level, scope: last.scope, agent: last.agent.id }, { sub: 'sub-ada', level: 'read', scope: 'org1', agent: 'a-fn1' });
    c = await m.connect(k2, 'org2', true);
    assert.equal(c.getInstructions(), 'Instructions for org2 at write.', 'server/discover carries them');
    assert.deepEqual((await c.listTools()).tools.map((t) => t.name).sort(), ['two_read', 'two_write']);
    await c.close();
    assert.equal((await discover(m.at, k1, 'org1')).instructions, 'Instructions for org1 at read.');
  } finally { await m.close(); }
});

test('instructions as a string reach both eras; the array form with none sends none, as before', async () => {
  const m = await mini({ tools: [{ name: 'x', title: 'X', description: 'x', readOnly: true, run: () => 'x' }], instructions: 'Use x.' });
  try {
    const c = await m.connect(writeKey, 'org1');
    assert.equal(c.getInstructions(), 'Use x.');
    await c.close();
    assert.equal((await discover(m.at, writeKey, 'org1')).instructions, 'Use x.');
  } finally { await m.close(); }
  const c = await connect(writeKey);
  assert.equal(c.getInstructions(), undefined);
  assert.deepEqual((await c.listTools()).tools.map((t) => t.name).sort(), ['add_note', 'whoami']);
  await c.close();
  assert.equal((await discover(site, writeKey, 'org1')).instructions, undefined);
});

test('a caller the tools function gives nothing lists no tools', async () => {
  const m = await mini({ tools: async () => [] });
  try {
    const c = await m.connect(writeKey, 'org1');
    assert.deepEqual((await c.listTools()).tools, []);
    await c.close();
  } finally { await m.close(); }
});

test('a tools function that gives a bad list fails the request and is logged', async () => {
  const logged = [];
  const m = await mini({ tools: async () => [{ name: 'bad name', title: 'B', description: 'b', run: () => 'b' }], log: (s) => logged.push(s) });
  try {
    await assert.rejects(m.connect(writeKey, 'org1'));
    assert.ok(logged.some((s) => /bad name/.test(s)), logged.join('\n'));
  } finally { await m.close(); }
});

// THE DOCS TOOLS, against a stand-in for GateIron.com/docs/v1 behind a stubbed fetch.
const hit = (page, section) => ({ page, section, heading: page + ' › ' + section, snippet: '…', chars: 10, url: 'https://GateIron.com/docs/' + page + '#' + section });
const docsAsked = [];
const docsFetch = async (url, init) => {
  const u = new URL(String(url));
  if (!u.pathname.startsWith('/docs/v1/')) { return fetch(url, init); }
  docsAsked.push(u.pathname + u.search);
  const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (u.pathname === '/docs/v1/search') {
    const site = u.searchParams.get('site');
    if (site === 'nue') { return send(200, { results: [hit('nue/help', 'start'), hit('shared/agents', 'words')] }); }
    if (site === 'shared') { return send(200, { results: [hit('shared/agents', 'words'), ...Array.from({ length: 9 }, (x, i) => hit('shared/p' + i, 's'))] }); }
    return send(400, { error: 'No site ' + site + '. The sites: nue, shared.' });
  }
  if (u.pathname === '/docs/v1/pages/nue/help') { return new Response('# Help\n' + (u.searchParams.get('section') || 'all'), { headers: { 'content-type': 'text/markdown' } }); }
  return send(404, { error: 'No page ' + u.pathname.slice('/docs/v1/pages/'.length) + '. /docs/v1/pages lists them.' });
};
const docsKeys = { read: newKey(), write: newKey() };
agents.set('a-docs-r', agent('a-docs-r', { keyHash: hash(docsKeys.read) }));
agents.set('a-docs-w', agent('a-docs-w', { level: 'write', keyHash: hash(docsKeys.write) }));
const own = (name) => ({ name, title: name, description: name, readOnly: true, run: () => 'own ' + name });
const LINE = 'search_docs and read_doc find and read Mini\'s docs and GateIron\'s shared and legal docs.';

test('docs: every level gets search_docs and read_doc after the product\'s tools, and one line of instructions', async () => {
  const m = await mini({ docs: 'nue', fetch: docsFetch, tools: [own('mine'), Object.assign(own('mine_w'), { level: 'write', readOnly: false })] });
  try {
    for (const [level, want] of [['read', ['mine', 'search_docs', 'read_doc']], ['write', ['mine', 'mine_w', 'search_docs', 'read_doc']]]) {
      const c = await m.connect(docsKeys[level], 'org1');
      assert.deepEqual((await c.listTools()).tools.map((t) => t.name), want, level);
      assert.equal(c.getInstructions(), LINE, 'the line alone when the product has none');
      await c.close();
    }
  } finally { await m.close(); }
});

test('search_docs: the product\'s results first, then shared and legal, deduplicated, eight at most; a 400 "No site" is no results', async () => {
  const m = await mini({ docs: 'nue', fetch: docsFetch, tools: [] });
  try {
    docsAsked.length = 0;
    const c = await m.connect(docsKeys.read, 'org1');
    const r = await c.callTool({ name: 'search_docs', arguments: { query: 'sign in' } });
    assert.ok(!r.isError, JSON.stringify(r.content));
    const got = JSON.parse(r.content[0].text).results.map((x) => x.page + '#' + x.section);
    assert.deepEqual(got, ['nue/help#start', 'shared/agents#words', ...[0, 1, 2, 3, 4, 5].map((i) => 'shared/p' + i + '#s')]);
    assert.deepEqual(docsAsked.map((a) => new URLSearchParams(a.split('?')[1]).get('site')).sort(), ['legal', 'nue', 'shared']);
    assert.ok(docsAsked.every((a) => a.includes('q=sign%20in')), docsAsked.join(' '));
    await c.close();
  } finally { await m.close(); }
});

test('read_doc: the Markdown of a page or a section in the product\'s, shared or legal docs; another site\'s page is refused unasked', async () => {
  const m = await mini({ docs: 'nue', fetch: docsFetch, tools: [] });
  try {
    const c = await m.connect(docsKeys.read, 'org1');
    assert.equal((await c.callTool({ name: 'read_doc', arguments: { page: 'nue/help', section: 'start' } })).content[0].text, '# Help\nstart');
    assert.equal((await c.callTool({ name: 'read_doc', arguments: { page: '/NUE/help/' } })).content[0].text, '# Help\nall');
    docsAsked.length = 0;
    for (const page of ['nothangman/help', 'shared/../nothangman/help', 'help']) {
      const r = await c.callTool({ name: 'read_doc', arguments: { page } });
      assert.equal(r.isError, true, page);
      assert.equal(r.content[0].text, 'read_doc reads pages under nue/, shared/, legal/ only.', page);
    }
    assert.equal(docsAsked.length, 0, 'a refused page is never fetched');
    const r = await c.callTool({ name: 'read_doc', arguments: { page: 'legal/none' } });
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /^No page legal\/none\./);
    await c.close();
  } finally { await m.close(); }
});

test('docs: a product tool of the same name wins; docs: false turns them off; the product\'s instructions come first', async () => {
  let m = await mini({ docs: 'nue', fetch: docsFetch, tools: [own('search_docs')], instructions: 'Own words.' });
  try {
    const c = await m.connect(docsKeys.read, 'org1');
    assert.deepEqual((await c.listTools()).tools.map((t) => t.name), ['search_docs', 'read_doc']);
    assert.equal((await c.callTool({ name: 'search_docs', arguments: {} })).content[0].text, 'own search_docs');
    assert.equal(c.getInstructions(), 'Own words.', 'no line for a pair the kit no longer gives whole');
    await c.close();
  } finally { await m.close(); }
  m = await mini({ docs: 'nue', fetch: docsFetch, tools: [own('mine')], instructions: async (caller) => 'Own words for ' + caller.scope + '.' });
  try {
    const c = await m.connect(docsKeys.read, 'org1');
    assert.equal(c.getInstructions(), 'Own words for org1.\n\n' + LINE);
    await c.close();
  } finally { await m.close(); }
  m = await mini({ docs: false, fetch: docsFetch, tools: [own('mine')], instructions: 'Own words.' });
  try {
    const c = await m.connect(docsKeys.read, 'org1');
    assert.deepEqual((await c.listTools()).tools.map((t) => t.name), ['mine']);
    assert.equal(c.getInstructions(), 'Own words.');
    await c.close();
  } finally { await m.close(); }
  m = await mini({ docs: undefined, fetch: docsFetch, tools: [] });
  try {
    const c = await m.connect(docsKeys.read, 'org1');
    assert.deepEqual((await c.listTools()).tools.map((t) => t.name), ['search_docs', 'read_doc'], 'omitted: the shared pages only');
    assert.equal(c.getInstructions(), 'search_docs and read_doc find and read GateIron\'s shared and legal docs.');
    const r = await c.callTool({ name: 'read_doc', arguments: { page: 'nue/help' } });
    assert.equal(r.isError, true, 'no product section to read');
    await c.close();
  } finally { await m.close(); }
  assert.throws(() => createAgents({ gateiron: gi, clientId: 'tst', clientSecret: 'secret', mcp: site + '/_api/mcp/{scope}', siteApi: site + '/gateiron',
    name: 'X', version: '1', levels: ['read'], tools: [], docs: 'Not A Key', grantable: async () => ({ scopes: [] }) }), /docs must be a section key/);
});

// The official suite's scenarios for a server that offers tools and holds no session or stream, each with the checks
// that cannot pass because they need what the kit does not offer: prompts, resources, elicitation and logging.
const CONFORMANCE = {
  '2026-07-28': { 'server-stateless': ['sep-2575-http-server-no-independent-requests-on-stream', 'sep-2575-missing-capability-http-400',
    'sep-2575-server-no-log-without-loglevel', 'sep-2575-server-rejects-undeclared-capability'],
  caching: ['sep-2549-prompts-list-caching-hints', 'sep-2549-resources-list-caching-hints', 'sep-2549-resources-templates-list-caching-hints'],
  'tools-list': [], 'tools-call-simple-text': [], 'tools-call-error': [], 'dns-rebinding-protection': [] },
  '2025-11-25': { 'server-initialize': [], ping: [], 'tools-list': [], 'tools-call-simple-text': [], 'tools-call-error': [],
    'dns-rebinding-protection': [] },
};
test('the official conformance suite', async (t) => {
  let k;
  const srv = http.createServer((req, res) => {
    req.headers.authorization = 'Bearer ' + writeKey;   // the suite sends none
    k.handler(req, res, () => { res.writeHead(404); res.end(); });
  });
  await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
  const at = 'http://127.0.0.1:' + srv.address().port;
  k = createAgents({ gateiron: gi, clientId: 'tst', clientSecret: 'secret', mcp: at + '/_api/mcp/{scope}', siteApi: at + '/gateiron', name: 'Test Site', version: '1.0.0',
    levels: ['read', 'write'], docs: false, log: () => {}, grantable: async () => ({ scopes: [] }), maxPerAgent: 8,
    tools: [
      { name: 'test_simple_text', title: 'Text', description: 'Text.', run: () => 'This is a simple text response for testing.' },
      { name: 'test_error_handling', title: 'Error', description: 'Error.', run: () => { throw new ToolError('This tool intentionally returns an error for testing'); } },
    ] });
  const bin = path.join(__dirname, '..', 'node_modules', '@modelcontextprotocol', 'conformance', 'dist', 'index.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gi-conformance-'));   // it writes ./results
  await Promise.all(Object.entries(CONFORMANCE).flatMap(([version, scenarios]) => Object.entries(scenarios).map(([name, cannot]) => t.test(version + ' ' + name, async () => {
    const p = spawn(process.execPath, [bin, 'server', '--url', at + '/_api/mcp/org1', '--scenario', name, '--spec-version', version], { cwd: dir });
    let out = ''; p.stdout.on('data', (c) => { out += c; }); p.stderr.on('data', (c) => { out += c; });
    await new Promise((r) => { p.on('close', r); });
    // eslint-disable-next-line no-control-regex
    out = out.replace(/\x1b\[[0-9;]*m/g, '');
    const checks = [...out.matchAll(/^\S+Z \[(\S+)\s*\] (\w+)/gm)];
    assert.ok(checks.some((c) => c[2] === 'SUCCESS'), out.slice(-2000));
    assert.deepEqual(checks.filter((c) => c[2] === 'FAILURE').map((c) => c[1]).sort(), cannot, out.slice(-3000));
  }))));
  await k.stop();
  srv.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
