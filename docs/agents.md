---
title: AI Agents
description: How a site gives AI agents its tools, over MCP and its own API.
group: Building
order: 90
---
# AI Agents

`gateiron-shared/agents` is a site's whole side of [Agents for Products](https://GateIron.com/docs/shared/agents-for-products): it checks every
agent's key or token, keeps the site's agents in memory from GateIron's change feed, answers GateIron's
who-may-give-what question, reports Last Used, and serves the MCP endpoint at each scope's address through the
official MCP SDK, to clients of the 2026-07-28 revision and of the 2025 revisions alike. The site gives its tools
and says who may give what; it stores nothing. Node 22.2 or later.

An agent acts as its maker, at the level the maker gave it, in one scope: a tool gets `caller.sub` (the maker's
GateIron sub) and runs as that person, never above `caller.level`. `caller.agent` says it is an AI and which one,
for logs and debugging.

The caller, built for each authenticated request and given to `tools`, `instructions` and every tool's `run`:

- `scope`: the scope key from the address, such as `org1` or `u-<sub>`.
- `sub`: the maker's GateIron sub.
- `level`: the agent's level, one of `levels`.
- `agent`: the site's copy of the agent: `id`, `name`, `serverName`, `scope` (`{ key, kind: 'org' | 'person', short }`),
  `maker`, `level`, `gen`, `via` (`file` or `app`), `clientName`, `createdAt`.

```js
const { createAgents, ToolError } = require('gateiron-shared/agents');
const agents = createAgents({
  gateiron: 'https://GateIron.com', clientId, clientSecret,
  mcp: 'https://NotHangman.com/api/mcp/{scope}',     // the manifest's agents.mcp
  siteApi: 'https://NotHangman.com/gateiron',         // the address registered with --site-api
  name: 'NotHangman', version: pkg.version,
  levels: ['read', 'write'],                          // the manifest's levels, least first
  grantable: async (sub) => ({ scopes: [{ key: 'u-' + sub, kind: 'person', short: username, name: 'Just You', levels: ['read', 'write'] }] }),
  tools: [
    { name: 'list_builds', title: 'List Builds', description: 'The person\'s saved builds.', readOnly: true,
      run: async (args, caller) => listBuilds(caller.sub) },
    { name: 'save_build', title: 'Save Build', description: 'Saves a build.', level: 'write',
      input: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      run: async ({ name }, caller) => {
        if (!name.trim()) { throw new ToolError('A build needs a name.'); }
        return saveBuild(caller.sub, name);
      } },
  ],
});
agents.start();                                       // reads the agents and the feed; reports Last Used each minute
app.use(agents.handler);
app.post('/gateiron/changed', (req, res) => { agents.ping(); res.status(204).end(); });   // beside the site's own reader
```

- `handler` serves `POST` (`GET`, `DELETE` and `subscriptions/*` are refused) at every address the `mcp` pattern makes,
  `GET /.well-known/oauth-protected-resource/<that path>`, and `POST <siteApi>/agents/grantable`; anything else goes
  to `next()`. A call with no key or a bad one gets 401 with the metadata's address; a call with an `Origin` other
  than the site's (or `opts.origins`) gets 403.
- A tool: `name` (64 characters at most, `A-Z a-z 0-9 _ . -`), `title`, `description`, `input` and `output` as JSON
  Schema, `level` (the lowest level that sees it; none for every level), `readOnly`, `destructive` (true unless
  `readOnly` or set false), `idempotent`, `openWorld`, and `run(args, caller, { signal })`. A string answers as text; anything
  else as JSON, and as `structuredContent` when `output` is given. A `ToolError` answers its message to the agent;
  any other throw is logged and answers "<name> failed."
- A call ends within `callMs` (30000): past it the agent is told the tool gave no answer, and one line is logged.
  `signal` fires then, and when the client leaves; pass it to `fetch` or a query, or the work goes on unheard.
- `maxAtOnce` (8) calls run at once in a process and `maxPerAgent` (4) for one agent. One past that waits up to `waitMs`
  (5000) for a place, then gets 503 with `Retry-After: 1`. Calls are never counted by the minute or the hour.
- `maxBody` is the largest request in bytes (4 MiB), past which a call gets 413. A file sent as base64 is a third larger
  than the file.
- A client may keep the tool list for five minutes, so a changed level shows there late; every call is still checked.
- `tools` is an array, or `async (caller) => Tool[]` called for each request, so the list can follow the scope's
  settings. Either way a tool above `caller.level` is left out after it, and `tools/list` and `tools/call` see the
  same list: a call to a tool not in it is refused as unknown.
- `instructions`, optional: a string, or `async (caller) => string`, sent as `instructions` in the answer to
  `initialize` (2025 revisions) and `server/discover` (2026-07-28). None sends none.
- `docs`: the product's section key on GateIron.com/docs, such as `nothangman`. Every caller also gets
  `search_docs` and `read_doc` over that section's public pages, then `shared/` and `legal/`, and the instructions
  gain a line naming them. Omitted: `shared/` and `legal/` only. `false`: neither tool. A product tool of the same
  name replaces the kit's.
- `grantable(sub)` answers the scopes GateIron may offer that person, as the contract's What the Site Answers says.
- `onChange(agent)` is called for every agent loaded or changed, for a site that keeps its own record of each one.
- `issuer` is GateIron's token issuer, `<gateiron's origin>/oauth` unless given (a test copy whose address differs).
- `check(req, scope?)` is the caller of the site's own REST route (`{ agent, sub, level, scope }`), for a `gia_` key or
  an app sign-in's token in `Authorization: Bearer`, checked as the MCP endpoint checks it, or null; `scope`, when
  given, must be the agent's. It counts toward Last Used, and throws with `.status` 503 while GateIron cannot be
  reached and the site holds no copy yet.
  An app sign-in's token is issued for the scope's MCP address, and AI apps send it there alone, so in practice a
  REST route sees connect-file (`gia_`) keys.
- `list()` the live agents, `address(scope)` a scope's MCP address, `remove(id)` removes an agent at GateIron (its
  maker left the scope), `poll()` reads the feed now, `stop()` stops and sends the last Last Used.
