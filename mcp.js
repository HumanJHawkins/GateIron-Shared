'use strict';
// AN MCP ENDPOINT on the official SDK, both protocol eras, stateless. No connection is held open: each request ends by a
// deadline, a call whose client leaves is told to stop, and only so many calls run at once. Calls are never counted by
// the minute or the hour. gateiron-shared/agents and GateIron.com's docs server serve through it.

const { Readable } = require('stream');

const CUT_MS = 2000;            // after the deadline, how long a response has to end before it is cut
const LIST_TTL_MS = 5 * 60 * 1000;

/** @param {import('http').ServerResponse} res @param {number} status @param {any} body @param {Record<string, string>} [headers] */
const json = (res, status, body, headers) => {
  res.writeHead(status, Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, headers || {}));
  res.end(body === undefined ? '' : JSON.stringify(body));
};
const rpcError = (/** @type {any} */ id, /** @type {number} */ code, /** @type {string} */ message) => ({ jsonrpc: '2.0', id, error: { code, message } });

/** A message the agent should read: a tool that throws one answers it as the tool's error. Any other throw is logged. */
class ToolError extends Error {}

/**
 * @typedef {{ name: string, title: string, description: string, input?: object, output?: object,
 *   readOnly?: boolean, destructive?: boolean, idempotent?: boolean, openWorld?: boolean,
 *   run: (args: any, caller: any, ctx: { signal: AbortSignal }) => any }} McpTool
 * @typedef {{ id: string, label: string, url: string, caller: any, tools: () => McpTool[] | Promise<McpTool[]>,
 *   instructions?: (tools: McpTool[]) => string | undefined | Promise<string | undefined> }} Who
 *   id: whom maxPerAgent counts; label: how a log line names them; url: the endpoint's own address
 */

/**
 * Places for calls running at once: `max` in all, `perKey` for one key, in order of arrival. take(key, signal) gives a
 * function that frees the place (once, however often it is called), or null when waitMs passes or the signal fires.
 * @param {number} max @param {number} perKey @param {number} waitMs
 */
function places(max, perKey, waitMs) {
  let held = 0;
  /** @type {Map<string, number>} */ const by = new Map();
  /** @type {{ key: string, go: (free: () => void) => void }[]} */ const waiting = [];
  const open = (/** @type {string} */ key) => held < max && (by.get(key) || 0) < perKey;
  function hold(/** @type {string} */ key) {
    held++;
    by.set(key, (by.get(key) || 0) + 1);
    let freed = false;
    return () => {
      if (freed) { return; }
      freed = true;
      held--;
      const n = by.get(key) - 1;
      if (n) { by.set(key, n); } else { by.delete(key); }
      for (let i = 0; i < waiting.length && held < max;) {
        if (open(waiting[i].key)) { const [w] = waiting.splice(i, 1); w.go(hold(w.key)); } else { i++; }
      }
    };
  }
  /** @returns {Promise<(() => void) | null>} */
  return (/** @type {string} */ key, /** @type {AbortSignal} */ signal) => new Promise((resolve) => {
    if (signal.aborted) { return resolve(null); }
    if (open(key)) { return resolve(hold(key)); }
    const w = { key, go: (/** @type {(() => void) | null} */ free) => { clearTimeout(timer); signal.removeEventListener('abort', leave); resolve(free); } };
    const leave = () => { waiting.splice(waiting.indexOf(w), 1); w.go(null); };
    const timer = setTimeout(leave, waitMs);
    signal.addEventListener('abort', leave, { once: true });
    waiting.push(w);
  });
}

/** The request's body, whether or not the site has read it already. @param {any} req @param {number} max @returns {Promise<string | Buffer>} */
function bodyOf(req, max) {
  if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) { return Promise.resolve(req.body); }
  if (req.body !== undefined && typeof req.body === 'object') { return Promise.resolve(JSON.stringify(req.body)); }
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */ let chunks = []; let size = 0;
    req.on('data', (/** @type {Buffer} */ c) => {
      size += c.length;
      if (size <= max) { chunks.push(c); } else { chunks = []; reject(Object.assign(new Error('too large'), { status: 413 })); }
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
    req.on('close', () => reject(new Error('the client left')));
  });
}

/**
 * @param {{ name: string, version: string, title?: string, callMs?: number, maxAtOnce?: number, maxPerAgent?: number,
 *   waitMs?: number, maxBody?: number, log?: (msg: string) => void }} opts
 */
function createMcp(opts) {
  const { callMs = 30000, maxAtOnce = 8, maxPerAgent = 4, waitMs = 5000, maxBody = 4 * 1024 * 1024 } = opts;
  for (const [k, v] of Object.entries({ callMs, maxAtOnce, maxPerAgent, waitMs, maxBody })) {
    if (!Number.isInteger(v) || v < 1) { throw new Error(k + ' must be a whole number above 0'); }
  }
  const log = opts.log || ((m) => console.error(m));
  const sdk = require('@modelcontextprotocol/server');
  const take = places(maxAtOnce, maxPerAgent, waitMs);
  const seconds = callMs / 1000 + (callMs === 1000 ? ' second' : ' seconds');
  // One validator for each schema's text: the SDK compiles and keeps one for every object it is given.
  /** @type {Map<string, any>} */ const schemas = new Map();
  const schema = (/** @type {any} */ o) => {
    const text = JSON.stringify(o);
    if (!schemas.has(text)) { schemas.set(text, sdk.fromJsonSchema(o)); }
    return schemas.get(text);
  };
  const noAnswer = 'No answer in ' + seconds + '.';
  const errorResult = (/** @type {string} */ text) => ({ content: [{ type: 'text', text }], isError: true });

  /** One tool call, answered by the deadline whether or not the tool ends. */
  async function answer(/** @type {McpTool} */ t, /** @type {any} */ args, /** @type {Who} */ who, /** @type {AbortSignal} */ signal) {
    const stopped = new Promise((resolve) => { signal.addEventListener('abort', () => resolve(signal), { once: true }); });
    try {
      const out = signal.aborted ? signal : await Promise.race([stopped, t.run(args || {}, who.caller, { signal })]);
      signal.throwIfAborted();
      if (typeof out === 'string') { return { content: [{ type: 'text', text: out }] }; }
      const text = JSON.stringify(out === undefined ? null : out);
      return t.output ? { content: [{ type: 'text', text }], structuredContent: out } : { content: [{ type: 'text', text }] };
    } catch (e) {
      if (signal.aborted) {
        if (signal.reason.late) { log('mcp tool ' + t.name + ' (' + who.label + '): no answer in ' + callMs + ' ms'); }
        return errorResult(t.name + ' gave no answer in ' + seconds + '.' + (t.readOnly ? '' : ' Check whether it did its work before calling it again.'));
      }
      if (e instanceof ToolError) { return errorResult(e.message); }
      log('mcp tool ' + t.name + ' (' + who.label + '): ' + (e && e.stack || e));
      return errorResult(t.name + ' failed.');
    }
  }

  async function serverFor(/** @type {Who} */ who, /** @type {AbortSignal} */ signal) {
    const tools = await who.tools();
    const instructions = who.instructions ? await who.instructions(tools) : undefined;
    const cached = { ttlMs: LIST_TTL_MS, cacheScope: /** @type {const} */ ('private') };
    // tools declared up front: a caller with no tools lists none, rather than finding tools/list missing. listChanged is
    // the SDK's default, and has each client hold a stream open for a notice no site sends.
    const server = new sdk.McpServer({ name: opts.name, version: opts.version, title: opts.title },
      { capabilities: { tools: { listChanged: false } }, instructions, cacheHints: { 'server/discover': cached, 'tools/list': cached } });
    // A 2025 batch's calls run one after another, in the one place the request holds, and let others in between.
    let turn = Promise.resolve();
    const breath = () => new Promise((resolve) => { setImmediate(resolve); });
    for (const t of tools) {
      server.registerTool(t.name, {
        title: t.title,
        description: t.description,
        inputSchema: schema(t.input || { type: 'object', properties: {} }),
        outputSchema: t.output ? schema(t.output) : undefined,
        annotations: { title: t.title, readOnlyHint: !!t.readOnly, destructiveHint: t.readOnly ? false : t.destructive !== false,
          idempotentHint: !!t.idempotent, openWorldHint: !!t.openWorld },
      }, /** @type {any} */ ((/** @type {any} */ args) => (turn = turn.then(breath).then(() => /** @type {any} */ (answer(t, args, who, signal))))));
    }
    return server;
  }
  const mcpHandler = sdk.createMcpHandler((ctx) => { const x = /** @type {any} */ (ctx.authInfo).extra; return serverFor(x.who, x.signal); },
    { maxRequestBodySize: maxBody, onerror: (e) => log('mcp: ' + e.message) });

  /** Answers one request whose caller the site has checked. Throws with .status 413 for a body over maxBody. */
  async function serve(/** @type {any} */ req, /** @type {import('http').ServerResponse} */ res, /** @type {Who} */ who) {
    if (res.closed || res.destroyed) { return; }
    if (req.method !== 'POST') { return json(res, 405, rpcError(null, -32000, 'Method not allowed.'), { allow: 'POST' }); }
    const gone = new AbortController();     // the client left
    const stop = new AbortController();     // what a tool hears: the client left, or the deadline passed
    /** @type {(() => void) | null} */ let free = null;
    /** @type {any} */ let timer = null;
    let what = req.method;
    const late = (/** @type {any} */ id) => json(res, 504, rpcError(id, -32603, noAnswer), { connection: 'close' });
    const deadline = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        stop.abort(Object.assign(new Error(noAnswer), { late: true }));
        timer = setTimeout(() => {
          log('mcp ' + what + ' (' + who.label + '): no response in ' + (callMs + CUT_MS) + ' ms, cut');
          if (res.headersSent) { res.destroy(); } else { late(null); }
        }, CUT_MS);
      }, callMs);
    };
    const over = () => {
      clearTimeout(timer);
      if (free) { free(); }
      if (!res.writableFinished) { gone.abort(); stop.abort(new Error('The client left.')); }
    };
    res.on('finish', over);
    res.on('close', over);
    deadline();
    try {
      const body = await bodyOf(req, maxBody);
      /** @type {any} */ let sent = null;
      try { sent = JSON.parse(body.toString()); } catch (e) { /* the SDK answers a parse error */ }
      const one = sent && !Array.isArray(sent) ? sent : {};
      const id = one.id === undefined ? null : one.id;
      if (typeof one.method === 'string') { what = one.method; }
      if (what.startsWith('subscriptions/')) { return json(res, 404, rpcError(id, -32601, 'Method not found')); }
      if ([].concat(sent).some((m) => m && m.method === 'tools/call')) {
        free = await take(who.id, stop.signal);
        if (gone.signal.aborted) { if (free) { free(); } return; }
        if (!free && stop.signal.aborted) {
          log('mcp ' + what + ' (' + who.label + '): not started in ' + callMs + ' ms');
          return late(id);
        }
        if (!free) { return json(res, 503, rpcError(id, -32000, 'Too many calls are running at once. Try again in a second.'), { 'retry-after': '1' }); }
        deadline();
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) { if (v !== undefined) { headers.set(k, Array.isArray(v) ? v.join(', ') : String(v)); } }
      const request = new Request(who.url, { method: 'POST', headers, body: /** @type {any} */ (body), signal: gone.signal });
      const r = await mcpHandler.fetch(request, { authInfo: { token: '', clientId: who.id, scopes: [], extra: { who, signal: stop.signal } } });
      if (res.headersSent || gone.signal.aborted) { if (r.body) { r.body.cancel().catch(() => {}); } return; }
      /** @type {Record<string, string>} */ const out = {};
      r.headers.forEach((v, k) => { out[k] = v; });
      res.writeHead(r.status, out);
      if (!r.body) { res.end(); return; }
      const stream = Readable.fromWeb(/** @type {any} */ (r.body));
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    } catch (e) {
      if (res.headersSent || gone.signal.aborted || (req.destroyed && !req.complete)) { return; }
      throw e;
    }
  }
  return { serve, close: () => mcpHandler.close() };
}

module.exports = { createMcp, ToolError, json };
