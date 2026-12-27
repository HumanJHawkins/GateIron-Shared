'use strict';
// gateiron-shared/mcp: every call ends, and only so many run at once.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createMcp } = require('../mcp');

const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientInfo': { name: 't', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (f, what) => { for (let i = 0; i < 200; i++) { if (f()) { return; } await wait(10); } assert.fail('never: ' + what); };

/** A site with these limits; the caller is the x-agent header. */
async function site(opts, tools, extra) {
  const log = [];
  const state = { now: 0, most: 0, started: 0, stopped: [], log };
  const mcp = createMcp(Object.assign({ name: 'Test', version: '1.0.0', log: (m) => log.push(m) }, opts));
  const all = [
    { name: 'slow', title: 'Slow', description: 'Waits.', input: { type: 'object', properties: { ms: { type: 'number' } } }, run: async ({ ms }) => {
      state.started++; state.now++; state.most = Math.max(state.most, state.now);
      await wait(ms); state.now--; return 'done';
    } },
    { name: 'never', title: 'Never', description: 'Never returns.', run: (args, caller, { signal }) => {
      state.started++; signal.addEventListener('abort', () => state.stopped.push(signal.reason.message)); return new Promise(() => {});
    } },
    { name: 'quits', title: 'Quits', description: 'Throws when stopped.', readOnly: true, run: (args, caller, { signal }) => new Promise((_, no) => { signal.addEventListener('abort', () => no(signal.reason)); }) },
    { name: 'breaks', title: 'Breaks', description: 'Throws.', run: () => { throw new Error('db down'); } },
  ].concat(tools || []);
  const srv = http.createServer((req, res) => {
    const id = String(req.headers['x-agent'] || 'a');
    mcp.serve(req, res, Object.assign({ id, label: 'agent ' + id, url: 'http://127.0.0.1/mcp', caller: { id }, tools: () => all }, extra))
      .catch((e) => { log.push('threw ' + e.message); res.writeHead(e.status || 500); res.end(); });
  });
  await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
  const url = 'http://127.0.0.1:' + srv.address().port + '/mcp';
  const send = (method, params, o = {}) => fetch(url, { method: 'POST', signal: o.signal || AbortSignal.timeout(8000),
    headers: Object.assign({ 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2026-07-28', 'mcp-method': method, 'x-agent': o.agent || 'a' },
      params && params.name ? { 'mcp-name': params.name } : {}),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: Object.assign({ _meta: META }, params) }) });
  const tool = (name, args, o) => send('tools/call', { name, arguments: args || {} }, o);
  return { url, send, tool, state, close: async () => { await mcp.close(); srv.closeAllConnections(); await new Promise((r) => { srv.close(r); }); } };
}

test('a tool that never returns: the caller is told at the deadline, the tool hears it, one line is logged', async () => {
  const s = await site({ callMs: 200 });
  const t0 = Date.now();
  const r = await s.tool('never');
  const body = await r.json();
  assert.ok(Date.now() - t0 >= 190 && Date.now() - t0 < 1500, (Date.now() - t0) + ' ms');
  assert.equal(body.result.isError, true);
  assert.equal(body.result.content[0].text, 'never gave no answer in 0.2 seconds. Check whether it did its work before calling it again.');
  assert.deepEqual(s.state.stopped, ['No answer in 0.2 seconds.']);
  assert.deepEqual(s.state.log, ['mcp tool never (agent a): no answer in 200 ms']);
  const q = await (await s.tool('quits')).json();
  assert.equal(q.result.content[0].text, 'quits gave no answer in 0.2 seconds.', 'one that throws when stopped answers the same');
  assert.equal(s.state.log.length, 2);
  await s.close();
});

test('a 2025-11-25 client\'s hung call ends at the deadline too', async () => {
  const s = await site({ callMs: 200 });
  const r = await fetch(s.url, { method: 'POST', signal: AbortSignal.timeout(3000), headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'never', arguments: {} } }) });
  assert.match(await r.text(), /gave no answer in 0\.2 seconds/);
  await s.close();
});

test('tools or instructions that never load: 504 just after the deadline', async () => {
  const s = await site({ callMs: 100 }, [], { tools: () => new Promise(() => {}) });
  const r = await s.send('tools/list');
  assert.equal(r.status, 504);
  assert.equal((await r.json()).error.code, -32603);
  assert.equal(s.state.log.length, 1);
  await s.close();
});

test('a client that hangs up stops its call and frees its place', async () => {
  const s = await site({ maxAtOnce: 1 });
  const gone = new AbortController();
  const left = s.tool('never', {}, { signal: gone.signal });
  await until(() => s.state.started === 1, 'the call starts');
  // One waiting in line that leaves gives up its place in it.
  const inLine = new AbortController();
  const quit = s.tool('slow', { ms: 1 }, { signal: inLine.signal, agent: 'b' });
  const next = s.tool('slow', { ms: 1 }, { agent: 'c' });
  await wait(50);
  inLine.abort(); await assert.rejects(quit);
  await wait(50);   // the server hears of it on another connection
  gone.abort(); await assert.rejects(left);
  assert.equal((await (await next).json()).result.content[0].text, 'done');
  assert.deepEqual(s.state.stopped, ['The client left.']);
  assert.equal(s.state.started, 2, 'the one that left the line never ran');
  assert.deepEqual(s.state.log, []);
  await s.close();
});

test('40 slow calls at once: 8 run, 4 for one agent, the rest wait and are all answered', async () => {
  const s = await site({});
  const all = await Promise.all(Array.from({ length: 40 }, (_, i) => s.tool('slow', { ms: 100 }, { agent: 'a' + (i % 10) }).then((r) => r.json())));
  assert.ok(all.every((b) => b.result.content[0].text === 'done'));
  assert.equal(s.state.most, 8);
  s.state.most = 0;
  await Promise.all(Array.from({ length: 20 }, () => s.tool('slow', { ms: 30 })));
  assert.equal(s.state.most, 4, 'one agent');
  await s.close();
});

test('past waitMs a call is refused with 503 and Retry-After; listing never waits; a failure frees its place', async () => {
  const s = await site({ maxPerAgent: 1, waitMs: 100 });
  const running = s.tool('slow', { ms: 600 });
  await until(() => s.state.started === 1, 'the call starts');
  const r = await s.tool('slow', { ms: 1 });
  assert.equal(r.status, 503);
  assert.equal(r.headers.get('retry-after'), '1');
  assert.deepEqual(await r.json(), { jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'Too many calls are running at once. Try again in a second.' } });
  assert.equal((await s.send('tools/list')).status, 200);
  assert.equal((await s.tool('slow', { ms: 1 }, { agent: 'b' })).status, 200, 'another agent has its own');
  await (await running).text();
  for (let i = 0; i < 3; i++) { assert.equal((await (await s.tool('breaks')).json()).result.content[0].text, 'breaks failed.'); }
  assert.equal((await s.tool('slow', { ms: 1 })).status, 200);
  await s.close();
});

test('a 2025 batch\'s calls run one at a time, in one place', async () => {
  const s = await site({});
  const r = await fetch(s.url, { method: 'POST', signal: AbortSignal.timeout(5000), headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26' },
    body: JSON.stringify(Array.from({ length: 6 }, (_, i) => ({ jsonrpc: '2.0', id: i + 1, method: 'tools/call', params: { name: 'slow', arguments: { ms: 20 } } }))) });
  assert.equal((await r.text()).split('"done"').length - 1, 6);
  assert.equal(s.state.most, 1);
  await s.close();
});

test('a schema compiles once, however many requests build it again', async () => {
  const sdk = require('@modelcontextprotocol/server');
  const real = sdk.fromJsonSchema; let made = 0;
  sdk.fromJsonSchema = (...a) => { made++; return real(...a); };
  try {
    const s = await site({}, [], { tools: () => [{ name: 'fresh', title: 'Fresh', description: 'x', input: { type: 'object', properties: { a: { type: 'string' } } }, output: { type: 'object' }, run: () => ({}) },
      { name: 'none', title: 'None', description: 'x', run: () => 'x' }] });
    for (let i = 0; i < 5; i++) { assert.equal((await s.send('tools/list')).status, 200); }
    assert.equal(made, 3);
    await s.close();
  } finally { sdk.fromJsonSchema = real; }
});

test('a batch of busy calls lets other requests in, and ends at the deadline', async () => {
  let ran = 0;
  const s = await site({ callMs: 150 }, [{ name: 'busy', title: 'Busy', description: 'x', readOnly: true, run: () => { ran++; const t = Date.now(); while (Date.now() - t < 20) { /* works */ } return 'ok'; } }]);
  const r = await fetch(s.url, { method: 'POST', signal: AbortSignal.timeout(5000), headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26' },
    body: JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ jsonrpc: '2.0', id: i + 1, method: 'tools/call', params: { name: 'busy', arguments: {} } }))) });
  assert.equal((await r.text()).split('gave no answer').length - 1, 50 - ran);
  assert.ok(ran < 15, ran + ' ran');
  await s.close();
});

test('an upload that outlasts the deadline is told so; a method but POST answers 405', async () => {
  const s = await site({ callMs: 200 });
  const u = new URL(s.url);
  const status = await new Promise((resolve, reject) => {
    const q = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: 'POST', headers: { 'content-type': 'application/json' } }, (res) => { res.resume(); resolve(res.statusCode); });
    q.on('error', reject);
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'slow', arguments: { ms: 1 } } });
    q.write(body.slice(0, 20)); setTimeout(() => q.end(body.slice(20)), 400);
  });
  assert.equal(status, 504);
  assert.deepEqual(s.state.log, ['mcp tools/call (agent a): not started in 200 ms']);
  for (const method of ['GET', 'DELETE', 'PUT']) { const r = await fetch(s.url, { method }); assert.equal(r.status, 405); assert.equal(r.headers.get('allow'), 'POST'); }
  await s.close();
});

test('discover and tools/list may be kept five minutes; a body over 4 MiB throws 413', async () => {
  const s = await site({});
  for (const m of ['server/discover', 'tools/list']) {
    const { result } = await (await s.send(m)).json();
    assert.equal(result.ttlMs, 300000, m);
    assert.equal(result.cacheScope, 'private', m);
  }
  const r = await fetch(s.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(5 * 1024 * 1024) }).catch((e) => e);
  assert.equal(r.status, 413);
  assert.throws(() => createMcp({ name: 'x', version: '1', callMs: 0 }), /callMs/);
  await s.close();
});

test('maxBody lets a larger request through, read by the kit or by the site already, in both eras', async () => {
  const file = Buffer.alloc(5 * 1024 * 1024, 1).toString('base64');
  const attach = { name: 'attach', title: 'Attach', description: 'x', input: { type: 'object', properties: { file: { type: 'string' } } }, run: ({ file: f }) => 'took ' + Buffer.from(f, 'base64').length };
  const mcp = createMcp({ name: 'T', version: '1', maxBody: 8 * 1024 * 1024, log: () => {} });
  const small = createMcp({ name: 'T', version: '1', log: () => {} });
  const srv = http.createServer(async (req, res) => {
    if (req.url === '/parsed') { const c = []; for await (const x of req) { c.push(x); } /** @type {any} */ (req).body = JSON.parse(Buffer.concat(c).toString()); }
    (req.url === '/small' ? small : mcp).serve(req, res, { id: 'a', label: 'a', url: 'http://127.0.0.1/mcp', caller: {}, tools: () => [attach] })
      .catch((e) => { res.writeHead(e.status || 500); res.end(); });
  });
  await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
  const send = (path, version, bytes) => fetch('http://127.0.0.1:' + srv.address().port + path, { method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': version, 'mcp-method': 'tools/call', 'mcp-name': 'attach' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { _meta: version === '2026-07-28' ? META : undefined, name: 'attach', arguments: { file: bytes } } }) });
  for (const version of ['2026-07-28', '2025-11-25']) {
    for (const path of ['/read', '/parsed']) { assert.match(await (await send(path, version, file)).text(), /took 5242880/, path + ' ' + version); }
    assert.equal((await send('/read', version, file + file)).status, 413);
    assert.equal((await send('/small', version, file)).status, 413);
  }
  srv.closeAllConnections(); srv.close();
});
