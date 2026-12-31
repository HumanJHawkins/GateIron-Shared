---
title: Preferences
description: How a site reads and changes a person's GateIron preferences.
group: Building
order: 80
---
# Preferences

`gateiron-shared/prefs` reads and changes a person's GateIron preferences for a site, caches the answers and keeps
answering from the cache while GateIron is unreachable. It needs no database: give it a key-value store to keep the
cache across restarts, or none to keep it in memory. A site that keeps GateIron's
organizations too uses [`sync`](sync.md), whose `prefs` are these.

```js
const { createPrefs } = require('gateiron-shared/prefs');
const p = createPrefs({ gateiron: 'https://GateIron.com', clientId, clientSecret, ns: 'nhs', store });
p.start();                                           // reads the change feed now and every 60 s
app.post('/gateiron/changed', p.pingHandler);        // <site api>/changed: GateIron's ping, answered 204
const prefs = await p.prefs.get(sub, { org });       // { version, ns, values: { key: { value, source, lockedBy } } }
await p.prefs.set(sub, { set: { 'nhs.sound': false }, reset: ['ui.theme'] }, { org });
await p.stop();
```

- `store` is `{ get(key), set(key, value) }`, both async; values are JSON and `get` answers `null` for a key never
  set. One two-column table (a text key, a JSON value) holds it. Without a store, the cache starts empty at each
  restart, so GateIron unreachable right after one answers everyone the registry's defaults.
- `get` answers from the cache while the entry is under 10 minutes old and nothing has changed it, else asks
  GateIron with `If-None-Match`. GateIron unreachable, the cached answer serves; a person never cached gets the
  registry's defaults for `ui` and the site's keys. A person GateIron will not answer for (404, 403) gets the
  defaults marked `unknown: true` and loses the cached entry; a person GateIron answers for never carries `unknown`.
- `set` writes through with `If-Match` and answers the person's new values. It throws with `.status` and `.body`
  (`{ error, key }`): 412 the cached version is stale (the next `get` fetches it again), 409 enforced, 403 a key or
  choice the person is too young for, 400 refused, 404 a person GateIron will not answer for.
- While GateIron is unreachable, `set` keeps the change with when it was made and answers with it, marked
  `pending: true`; `get` answers it too. The next poll, or the person's next `set`, sends it, and GateIron keeps
  whichever change of a key was made later. One GateIron refuses then (locked since, or no longer a key) is dropped.
- The feed marks a person's entries stale when their preferences or memberships change, and each poll refreshes up
  to 50 of them; an organization's default or lock makes every entry check again at its next read. `poll()` reads
  the feed at once. `opts.fetch`, `opts.pollMs` and `opts.log` replace the defaults.
- A site reading `/api/v1/changes` itself answers a 410 as this does: it moves its cursor to the `next` given and
  fetches every cached person again at their next read.
- The feed's cursor is the store's `cursor` key. A test that points a used store at a fresh GateIron database clears it
  first, or its first poll starts past the new feed.
