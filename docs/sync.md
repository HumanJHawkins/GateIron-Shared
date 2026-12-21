# The site's copy of organizations and preferences

`gateiron-shared/sync` keeps GateIron's organizations, members, product roles, classes and enrollments for the
organizations linked to a site's product in the site's own Postgres, and caches people's preferences, so the site
reads them locally and keeps working while GateIron is down. GateIron.com's `docs/shared/ORGS-AND-PREFERENCES.md` is the
contract. Node's built-ins only; the site passes its Postgres client.

```js
const { createSync } = require('gateiron-shared/sync');
const sync = createSync({
  gateiron: 'https://GateIron.com', clientId, clientSecret, ns: 'nue',
  db: {
    query: (sql, params) => pool.query(sql, params),
    tx: async (fn) => { const c = await pool.connect(); try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
      catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); } },
  },
});
await sync.migrate();                       // the gi_* tables; safe to run at every start
sync.start();                               // reads the feed now and every 60 s; reconciles every 24 h
app.post('/gateiron/changed', sync.pingHandler);   // <site api>/changed: GateIron's ping, answered 204
const prefs = await sync.prefs.get(sub, { org });  // { version, ns, values: { key: { value, source, lockedBy } } }
await sync.prefs.set(sub, { set: { 'nue.notifications.digest': 'weekly' } }, { org });
await sync.stop();
```

- `query(sql, params)` answers pg's result or an array of rows; `tx(fn)` runs `fn(client)` in one transaction,
  `client.query` the same.
- Tables: `gi_org`, `gi_org_domain` (verified domains only), `gi_membership`, `gi_member_role` (this product's
  roles), `gi_class`, `gi_enrollment`, each with `root_id`, the payload's fields in snake_case and `synced_at`;
  `gi_pref_cache`; `gi_sync_state` (the cursor, the roots awaiting a snapshot, the registry, the last
  reconciliation). A site's own tables point
  at `gi_org.id` without a foreign key: the copy deletes what GateIron deleted.
- Events are applied in seq order, the cursor saved in the same transaction. A first start or a `410` takes every
  linked organization's snapshot and reads on. A newly linked organization is snapshotted, kept as awaiting with
  the cursor until its snapshot is applied and retried at the start of each poll; an ended link drops its rows. `reconcile()` matches every linked organization to its snapshot and drops the rest.
- `prefs` is `gateiron-shared/prefs` ([Preferences](prefs.md)) with its cache in `gi_pref_cache` and `gi_sync_state`.
- `poll()`, `reconcile()` and `resync()` run a step at once. `opts.fetch`, `opts.pollMs` and `opts.log` replace
  the defaults.
- Its test needs a Postgres server it may create a database on: `GI_SYNC_TEST_URL`, else the local devstack's.
