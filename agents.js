'use strict';
// AI AGENTS ON A GATEIRON SITE: the site's side of GateIron.com's docs/shared/AGENTS-FOR-PRODUCTS.md in one piece. GateIron
// issues every agent; this checks each call's key or token, keeps the site's copy of its agents from the change feed,
// answers GateIron's questions, reports Last Used and serves the MCP endpoint (the official SDK, both protocol eras,
// stateless). The site gives its tools and says who may give what. An agent acts as its maker, at the level the
// maker chose, in one scope.

const crypto = require('crypto');
const { Readable } = require('stream');
const zlib = require('zlib');
const { client, fail, poller } = require('./prefs');

const HEAD = '999999999999999999';
const POLL_MS = 60 * 1000;
const USED_MS = 60 * 1000;
const JWKS_REFRESH_MS = 60 * 1000;
const JWKS_RETRY_MS = 5 * 1000;
const SKEW_S = 30;

const b64url = (s) => Buffer.from(String(s), 'base64url');
const json = (res, status, body, headers) => {
  res.writeHead(status, Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, headers || {}));
  res.end(body === undefined ? '' : JSON.stringify(body));
};

/** A connect file's key: gia_, 43 base64url characters, then their CRC-32 as 8 lowercase hex digits. */
const keyShape = (k) => /^gia_[A-Za-z0-9_-]{43}[0-9a-f]{8}$/.test(k) && zlib.crc32(k.slice(4, 47)).toString(16).padStart(8, '0') === k.slice(47);

/**
 * @typedef {{ id: string, scope: { key: string, kind: 'org' | 'person', short: string }, maker: string, name: string,
 *   serverName: string, level: string, gen: number, via: 'file' | 'app', clientName: string | null, createdAt: string,
 *   removedAt: string | null, keyHash: string | null }} Agent
 * @typedef {{ agent: Agent, sub: string, level: string, scope: string }} Caller  sub: the maker, whom the agent acts as
 * @typedef {{ name: string, title: string, description: string, input?: object, output?: object, level?: string,
 *   readOnly?: boolean, destructive?: boolean, idempotent?: boolean, openWorld?: boolean,
 *   run: (args: any, caller: Caller) => any }} Tool
 */

/** A message the agent should read: a tool that throws one answers it as the tool's error. Any other throw is logged. */
class ToolError extends Error {}

// THE DOCS TOOLS: the product's section of GateIron.com/docs, then shared/ and legal/, public pages only.
const DOCS_LIMIT = 8;
/** The sections the docs tools read, the product's first; none when `docs` is false. @param {any} opts */
function docsSites(opts) {
  if (opts.docs === false) { return []; }
  if (opts.docs !== undefined && !/^[a-z0-9-]{1,64}$/.test(opts.docs)) { throw new Error('createAgents: docs must be a section key such as nothangman, or false'); }
  return [...new Set([opts.docs, 'shared', 'legal'].filter(Boolean))];
}
/** @param {any} opts */
const docsLine = (opts) => 'search_docs and read_doc find and read ' + (opts.docs ? opts.name + '\'s docs and ' : '') + 'GateIron\'s shared and legal docs.';
/** @param {any} opts @param {typeof fetch} f @returns {Tool[]} */
function docsToolsFor(opts, f) {
  const sites = docsSites(opts);
  if (!sites.length) { return []; }
  const base = String(opts.gateiron).replace(/\/+$/, '') + '/docs/v1';
  const get = (url) => f(url, { signal: AbortSignal.timeout(10000) });
  const list = sites.map((s) => s + '/').join(', ');
  return [
    { name: 'search_docs', title: 'Search Docs', readOnly: true, idempotent: true,
      description: 'Finds the sections of the docs (' + list + ') that answer a question. Each result names its page and section for read_doc.',
      input: { type: 'object', properties: { query: { type: 'string', description: 'Words or names to find.' } }, required: ['query'] },
      run: async ({ query }) => {
        const q = String(query || '').trim();
        if (!q) { throw new ToolError('Give a query.'); }
        const found = await Promise.all(sites.map(async (site) => {
          const r = await get(base + '/search?q=' + encodeURIComponent(q) + '&site=' + site + '&limit=' + DOCS_LIMIT);
          const body = await r.json().catch(() => null);
          // A section with no public pages yet answers 400 "No site …".
          if (r.status === 400 && body && /^No site /.test(String(body.error))) { return []; }
          if (!r.ok || !body) { throw new Error('docs search ' + site + ': ' + r.status); }
          return body.results || [];
        }));
        const seen = new Set();
        const results = found.flat().filter((x) => { const k = x.page + '#' + (x.section || ''); return !seen.has(k) && seen.add(k); });
        return { results: results.slice(0, DOCS_LIMIT) };
      } },
    { name: 'read_doc', title: 'Read Doc', readOnly: true, idempotent: true,
      description: 'Reads a page of the docs (' + list + ') as Markdown, or one section of it.',
      input: { type: 'object', properties: { page: { type: 'string', description: 'The page, as search_docs names it, such as shared/agents-for-products.' },
        section: { type: 'string', description: 'A section of the page, as search_docs names it.' } }, required: ['page'] },
      run: async ({ page, section }) => {
        const p = String(page || '').toLowerCase().replace(/^\/+|\/+$/g, '');
        const parts = p.split('/');
        if (!/^[a-z0-9-]+\/[a-z0-9._/-]+$/.test(p) || !sites.includes(parts[0]) || parts.some((x) => x === '.' || x === '..')) {
          throw new ToolError('read_doc reads pages under ' + list + ' only.');
        }
        const r = await get(base + '/pages/' + p + (section ? '?section=' + encodeURIComponent(String(section)) : ''));
        if (r.status === 404) { const b = await r.json().catch(() => null); throw new ToolError((b && b.error) || 'No page ' + p + '.'); }
        if (!r.ok) { throw new Error('docs page ' + p + ': ' + r.status); }
        return await r.text();
      } },
  ];
}

/**
 * @param {{ gateiron: string, clientId: string, clientSecret: string, mcp: string, siteApi: string, name: string,
 *   version: string, levels: string[], tools: Tool[] | ((caller: Caller) => Tool[] | Promise<Tool[]>),
 *   instructions?: string | ((caller: Caller) => string | null | undefined | Promise<string | null | undefined>),
 *   docs?: string | false, grantable: (sub: string) => Promise<{ scopes: any[] }>,
 *   onChange?: (agent: Agent) => any, origins?: string[], issuer?: string, fetch?: typeof fetch, pollMs?: number,
 *   log?: (msg: string) => void }} opts
 */
function createAgents(opts) {
  for (const k of /** @type {const} */ (['gateiron', 'clientId', 'clientSecret', 'mcp', 'siteApi', 'name', 'version', 'levels', 'tools', 'grantable'])) {
    if (!opts || !opts[k]) { throw new Error('createAgents: ' + k + ' is required'); }
  }
  const log = opts.log || ((m) => console.error(m));
  const f = opts.fetch || globalThis.fetch;
  const call = client(opts);
  const issuer = opts.issuer || new URL(opts.gateiron).origin + '/oauth';
  const jwksUrl = String(opts.gateiron).replace(/\/+$/, '') + '/oauth/jwks';
  // The MCP address pattern, as GateIron writes an address: the host in lowercase.
  const pattern = new URL(opts.mcp.replace('{scope}', '__SCOPE__'));
  if (!pattern.pathname.includes('__SCOPE__')) { throw new Error('createAgents: mcp must hold {scope} in its path'); }
  const origin = pattern.origin;
  const [pre, post] = pattern.pathname.split('__SCOPE__');
  const apiPath = new URL(opts.siteApi).pathname.replace(/\/+$/, '');
  const prmPrefix = '/.well-known/oauth-protected-resource';
  const origins = new Set([origin, ...(opts.origins || [])].map((o) => new URL(o).origin));
  const rank = (level) => opts.levels.indexOf(level);
  const checkTools = (/** @type {Tool[]} */ tools) => {
    if (!Array.isArray(tools)) { throw new Error('createAgents: tools must be an array or give one'); }
    for (const t of tools) {
      if (!/^[A-Za-z0-9_.-]{1,64}$/.test(t.name)) { throw new Error('createAgents: tool name ' + t.name + ' must be 1 to 64 of A-Z a-z 0-9 _ . -'); }
      if (t.level && rank(t.level) < 0) { throw new Error('createAgents: tool ' + t.name + ' names an unknown level ' + t.level); }
    }
    return tools;
  };
  if (typeof opts.tools !== 'function') { checkTools(opts.tools); }
  const docsTools = docsToolsFor(opts, f);
  // The product's tools, then the kit's docs tools whose names the product's do not already use.
  const toolsFor = async (/** @type {Caller} */ caller) => {
    const own = typeof opts.tools === 'function' ? checkTools(await opts.tools(caller)) : opts.tools;
    return own.concat(docsTools.filter((d) => !own.some((t) => t.name === d.name)));
  };
  const instructionsFor = async (/** @type {Caller} */ caller, /** @type {Tool[]} */ tools) => {
    const i = typeof opts.instructions === 'function' ? await opts.instructions(caller) : opts.instructions;
    const own = i ? String(i) : '';
    const line = docsTools.length && docsTools.every((d) => tools.includes(d)) ? docsLine(opts) : '';
    return [own, line].filter(Boolean).join('\n\n') || undefined;
  };

  /** The scope key a path names, or null. */
  const scopeOf = (path) => {
    if (!path.startsWith(pre) || !path.endsWith(post)) { return null; }
    const key = path.slice(pre.length, path.length - post.length);
    return /^[A-Za-z0-9._~-]{1,100}$/.test(key) && key !== '.' && key !== '..' ? key : null;
  };
  const address = (scope) => origin + pre + scope + post;
  const metadataUrl = (scope) => origin + prmPrefix + pre + scope + post;

  // THE COPY: live agents by id and by key hash, from GET /api/v1/agents and then the feed.
  /** @type {Map<string, Agent>} */ const byId = new Map();
  /** @type {Map<string, Agent>} */ const byHash = new Map();
  let loaded = false;
  function put(/** @type {Agent} */ a) {
    const old = byId.get(a.id);
    if (old && old.keyHash) { byHash.delete(old.keyHash); }
    if (a.removedAt) { byId.delete(a.id); } else {
      byId.set(a.id, a);
      if (a.keyHash) { byHash.set(a.keyHash, a); }
    }
    if (opts.onChange) { Promise.resolve().then(() => opts.onChange(a)).catch((e) => log('gateiron agents onChange: ' + e.message)); }
  }
  async function loadAll() {
    const r = await call('GET', '/api/v1/agents');
    if (r.status !== 200 || !r.body) { throw fail('agents', r); }
    const before = new Map(byId);
    byId.clear(); byHash.clear();
    for (const a of r.body.agents || []) { before.delete(a.id); put(a); }
    // An agent the list no longer holds was removed while the kit was not reading the feed.
    for (const a of before.values()) { put(Object.assign({}, a, { removedAt: new Date().toISOString() })); }
    loaded = true;
  }
  let cursor = null;
  async function readFeed(resynced = false) {
    if (cursor == null) {
      // The top of the feed first, then the list: an event between the two is read again, never missed.
      const top = await call('GET', '/api/v1/changes?after=' + HEAD + '&limit=1');
      if (top.status !== 200 && top.status !== 410) { throw fail('changes', top); }
      const next = top.body && top.body.next;
      await loadAll();
      cursor = next;
    }
    for (let guard = 0; guard < 10000; guard++) {
      const r = await call('GET', '/api/v1/changes?after=' + cursor + '&limit=500');
      if (r.status === 410 && r.body && r.body.next != null) {
        cursor = null;
        if (resynced) { throw fail('changes after a resync', r); }
        return readFeed(true);
      }
      if (r.status !== 200 || !r.body) { throw fail('changes', r); }
      const events = r.body.events || [];
      for (const ev of events) { if (ev.topic === 'agent' && ev.payload) { put(ev.payload); } }
      cursor = r.body.next;
      if (events.length < 500) { break; }
    }
  }
  const feed = poller(readFeed, opts.pollMs || POLL_MS, log, 'gateiron agents');

  // LAST USED: each agent's latest call, sent at most once a minute.
  /** @type {Map<string, string>} */ const used = new Map();
  async function sendUsed() {
    if (!used.size) { return; }
    const agents = [...used].map(([id, at]) => ({ id, at }));
    used.clear();
    const r = await call('POST', '/api/v1/agents/used', { body: { agents } });
    if (r.status !== 200) { log('gateiron agents used: ' + r.status); }
  }
  /** @type {ReturnType<typeof setInterval> | null} */ let usedTimer = null;

  // GATEIRON'S KEYS, by kid; an unknown kid fetches them again, at most once a minute.
  /** @type {Map<string, crypto.KeyObject>} */ const keys = new Map();
  let keysAt = 0;
  let keysFailedAt = 0;
  const unreachable = () => Object.assign(new Error('GateIron is unreachable'), { status: 503 });
  // An unknown kid while GateIron cannot be reached is GateIron's outage, not a bad token: it throws a 503.
  async function keyFor(kid) {
    if (!keys.has(kid) && Date.now() - keysAt > JWKS_REFRESH_MS) {
      if (Date.now() - keysFailedAt < JWKS_RETRY_MS) { throw unreachable(); }
      let r = null;
      try { r = await f(jwksUrl, { signal: AbortSignal.timeout(5000) }); } catch (e) { r = null; }
      if (!r || !r.ok) { keysFailedAt = Date.now(); throw unreachable(); }
      for (const jwk of (await r.json()).keys || []) {
        if (jwk.kty === 'RSA' && jwk.kid) { keys.set(jwk.kid, crypto.createPublicKey({ key: jwk, format: 'jwk' })); }
      }
      keysAt = Date.now();
    }
    return keys.get(kid) || null;
  }
  /** A GateIron JWT's claims when its signature, typ, iss, aud and times hold; else null. */
  async function verify(token, typ, aud) {
    const parts = String(token).split('.');
    if (parts.length !== 3) { return null; }
    let header; let claims;
    try { header = JSON.parse(b64url(parts[0]).toString()); claims = JSON.parse(b64url(parts[1]).toString()); } catch (e) { return null; }
    if (!header || header.alg !== 'RS256' || String(header.typ).toLowerCase().replace(/^application\//, '') !== typ) { return null; }
    const key = await keyFor(String(header.kid));
    if (!key || !crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, b64url(parts[2]))) { return null; }
    const now = Date.now() / 1000;
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== issuer || !auds.includes(aud) || !(claims.exp > now - SKEW_S) || (claims.nbf && claims.nbf > now + SKEW_S)) { return null; }
    return claims;
  }

  /** The agent a bearer key or token at this scope's address belongs to, or null. */
  async function agentFor(bearer, scope) {
    let a = null;
    if (bearer.startsWith('gia_')) {
      if (keyShape(bearer)) { a = byHash.get(crypto.createHash('sha256').update(bearer).digest('hex')) || null; }
    } else {
      const c = await verify(bearer, 'at+jwt', address(scope));
      a = c && byId.get(String(c.agent));
      if (a && Number(a.gen) !== Number(c.gen)) { a = null; }
    }
    return a && !a.removedAt && a.scope && a.scope.key === scope ? a : null;
  }

  // THE MCP SERVER, built per request for one agent: the caller's tools that its level allows, and its instructions.
  const sdk = require('@modelcontextprotocol/server');
  const errorResult = (text) => ({ content: [{ type: 'text', text }], isError: true });
  async function serverFor(/** @type {Caller} */ caller) {
    const tools = await toolsFor(caller);
    const instructions = await instructionsFor(caller, tools);
    // tools declared up front: a caller with no tools lists none, rather than finding tools/list missing. listChanged is
    // the SDK's default, and has each client hold a stream open for a notice no site sends.
    const server = new sdk.McpServer({ name: opts.name, version: opts.version }, { capabilities: { tools: { listChanged: false } }, instructions });
    for (const t of tools) {
      if (t.level && rank(caller.level) < rank(t.level)) { continue; }
      server.registerTool(t.name, {
        title: t.title,
        description: t.description,
        inputSchema: sdk.fromJsonSchema(/** @type {any} */ (t.input || { type: 'object', properties: {} })),
        outputSchema: t.output ? sdk.fromJsonSchema(/** @type {any} */ (t.output)) : undefined,
        annotations: { title: t.title, readOnlyHint: !!t.readOnly, destructiveHint: t.readOnly ? false : t.destructive !== false,
          idempotentHint: !!t.idempotent, openWorldHint: !!t.openWorld },
      }, /** @type {any} */ (async (args) => {
        try {
          const out = await t.run(args || {}, caller);
          if (typeof out === 'string') { return { content: [{ type: 'text', text: out }] }; }
          const text = JSON.stringify(out === undefined ? null : out);
          return t.output ? { content: [{ type: 'text', text }], structuredContent: out } : { content: [{ type: 'text', text }] };
        } catch (e) {
          if (e instanceof ToolError) { return errorResult(e.message); }
          log('gateiron agents tool ' + t.name + ' (agent ' + caller.agent.id + '): ' + (e && e.stack || e));
          return errorResult(t.name + ' failed.');
        }
      }));
    }
    return server;
  }
  const mcpHandler = sdk.createMcpHandler((ctx) => serverFor(/** @type {any} */ (ctx.authInfo).extra.caller), { onerror: (e) => log('gateiron agents mcp: ' + e.message) });

  async function bodyOf(req) {
    if (req.body !== undefined && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) { return JSON.stringify(req.body); }
    if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) { return req.body; }
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 4 * 1024 * 1024) { throw Object.assign(new Error('too large'), { status: 413 }); } chunks.push(c); }
    return Buffer.concat(chunks);
  }

  /** { id } of a request to hold a notification stream open, else null. */
  function listenId(body) {
    let m; try { m = JSON.parse(body.toString()); } catch (e) { return null; }
    return m && typeof m.method === 'string' && m.method.startsWith('subscriptions/') ? { id: m.id === undefined ? null : m.id } : null;
  }

  async function serveMcp(req, res, scope) {
    const o = req.headers.origin;
    if (o && !origins.has(o)) { return json(res, 403, { error: 'Origin not allowed.' }); }
    const auth = String(req.headers.authorization || '');
    const bearer = /^Bearer\s+(\S+)$/i.exec(auth);
    const challenge = (error) => ({ 'www-authenticate': 'Bearer ' + (error ? 'error="' + error + '", ' : '') + 'resource_metadata="' + metadataUrl(scope) + '", scope="agent"' });
    if (!bearer) { return json(res, 401, { error: 'Sign-in required.' }, challenge(null)); }
    if (!loaded) { await feed.poll().catch(() => {}); }
    if (!loaded) { throw unreachable(); }
    const agent = await agentFor(bearer[1], scope);
    if (!agent) { return json(res, 401, { error: 'This key or token is not valid here.' }, challenge('invalid_token')); }
    used.set(agent.id, new Date().toISOString());
    /** @type {Caller} */
    const caller = { agent, sub: agent.maker, level: agent.level, scope };
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) { if (v !== undefined) { headers.set(k, Array.isArray(v) ? v.join(', ') : String(v)); } }
    const body = req.method === 'POST' ? await bodyOf(req) : undefined;
    // Held streams fill a LiteSpeed process's few connections, and the site's other requests then hang.
    const listen = body && listenId(body);
    if (listen) { return json(res, 404, { jsonrpc: '2.0', id: listen.id, error: { code: -32601, message: 'Method not found' } }); }
    const gone = new AbortController();
    res.on('close', () => gone.abort());
    const request = new Request(address(scope), { method: req.method, headers, body, signal: gone.signal });
    const r = await mcpHandler.fetch(request, { authInfo: { token: bearer[1], clientId: agent.clientName || agent.id, scopes: ['agent'], extra: { caller } } });
    const out = {};
    r.headers.forEach((v, k) => { out[k] = v; });
    res.writeHead(r.status, out);
    if (!r.body) { res.end(); return; }
    const stream = Readable.fromWeb(/** @type {any} */ (r.body));
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  /**
   * The caller of one of the site's own routes (GN-3239): the agent a request's bearer key or token belongs to, as the
   * MCP endpoint would take it, or null. A token counts only at the MCP address of its agent's scope; `scope`, when
   * given, must be that scope. Counts toward Last Used. Throws with .status 503 while GateIron cannot be reached.
   * @param {{ headers: Record<string, any> }} req @param {string} [scope] @returns {Promise<Caller | null>}
   */
  async function check(req, scope) {
    const bearer = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
    if (!bearer) { return null; }
    if (!loaded) { await feed.poll().catch(() => {}); }
    if (!loaded) { throw unreachable(); }
    let key = scope;
    if (!key) {
      // The scope the key or token names; agentFor then checks it as the MCP endpoint does.
      let a = null;
      if (bearer[1].startsWith('gia_')) { a = keyShape(bearer[1]) ? byHash.get(crypto.createHash('sha256').update(bearer[1]).digest('hex')) : null; } else {
        try { a = byId.get(String(JSON.parse(b64url(String(bearer[1]).split('.')[1] || '').toString()).agent)); } catch (e) { a = null; }
      }
      if (!a || !a.scope) { return null; }
      key = a.scope.key;
    }
    const agent = await agentFor(bearer[1], key);
    if (!agent) { return null; }
    used.set(agent.id, new Date().toISOString());
    return { agent, sub: agent.maker, level: agent.level, scope: key };
  }

  async function serveGrantable(req, res) {
    const bearer = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
    const c = bearer && await verify(bearer[1], 'site-query+jwt', opts.clientId);
    if (!c || c.purpose !== 'agents.grantable' || !c.sub) { return json(res, 401, { error: 'Not GateIron.' }); }
    const answer = await opts.grantable(String(c.sub));
    return json(res, 200, { scopes: (answer && answer.scopes) || [] });
  }

  /**
   * Express-compatible: the MCP endpoint at every scope's address, each address's protected resource metadata, and
   * POST <siteApi>/agents/grantable. Anything else goes to next().
   */
  function handler(req, res, next) {
    // The path as the site's router sees it, never normalized, so the kit answers exactly the addresses it names.
    const path = String(req.originalUrl || req.url).split('?')[0];
    const run = (p) => p.catch((e) => {
      if (e && e.status === 413) { return json(res, 413, { error: 'Too large.' }); }
      if (e && e.status === 503) { return json(res, 503, { error: 'Try again in a minute.' }, { 'retry-after': '30' }); }
      log('gateiron agents: ' + (e && e.stack || e));
      if (!res.headersSent) { json(res, 500, { error: 'Something went wrong.' }); }
    });
    if (path === apiPath + '/agents/grantable' && req.method === 'POST') { return run(serveGrantable(req, res)); }
    if (path.startsWith(prmPrefix + '/')) {
      const scope = scopeOf(path.slice(prmPrefix.length));
      if (scope && req.method === 'GET') {
        return json(res, 200, { resource: address(scope), authorization_servers: [issuer], scopes_supported: ['agent'],
          bearer_methods_supported: ['header'], resource_name: opts.name }, { 'cache-control': 'public, max-age=3600' });
      }
    }
    const scope = scopeOf(path);
    if (scope) { return run(serveMcp(req, res, scope)); }
    return next ? next() : json(res, 404, { error: 'Not found.' });
  }

  return {
    handler,
    /** Follows the feed and reports Last Used. */
    start() {
      feed.start();
      if (!usedTimer) { usedTimer = setInterval(() => { sendUsed().catch((e) => log('gateiron agents used: ' + e.message)); }, USED_MS); if (usedTimer.unref) { usedTimer.unref(); } }
    },
    async stop() {
      if (usedTimer) { clearInterval(usedTimer); usedTimer = null; }
      await feed.stop();
      await sendUsed().catch(() => {});
      await mcpHandler.close();
    },
    /** Reads the feed now: call it from the site's POST <siteApi>/changed beside its own reader. */
    ping: () => { feed.poll().catch((e) => log('gateiron agents: ' + e.message)); },
    poll: feed.poll,
    /** The site's live agents, from its copy. @returns {Agent[]} */
    list: () => [...byId.values()],
    /** The MCP address of a scope, as GateIron writes it. */
    address,
    check,
    /** The site removes an agent (its maker left the scope): GateIron's feed carries the removal back. */
    async remove(id) {
      const r = await call('DELETE', '/api/v1/agents/' + encodeURIComponent(id));
      if (r.status !== 200 && r.status !== 404) { throw fail('agent remove', r); }
      if (r.body && r.body.agent) { put(r.body.agent); }
    },
    sendUsed,
  };
}

module.exports = { createAgents, ToolError };
