# Where a sign-in returns to

Every site that takes a `returnTo` (or any address to send the browser to after a sign-in) passes it
through `safeReturnTo`, on the server and in a page, and through nothing else. It gives back a path
on the site, re-serialised, or `'/'` (or the second argument) for anything that could reach another
host: a backslash, a tab or newline, `/.//host`, a scheme. A site does not write its own check.

```js
const { safeReturnTo } = require('gateiron-shared/returnTo');   // or: import { safeReturnTo } from 'gateiron-shared/returnTo'
res.redirect(safeReturnTo(req.query.returnTo));
```

In a page, serve `assets/returnTo.js` and call `GateIronReturnTo.safeReturnTo(value)`.
