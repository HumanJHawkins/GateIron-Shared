---
title: Links To and From GateIron
description: The way back from a GateIron.com page to the site, and where a sign-in may send the browser.
group: Building
order: 70
was: way-back#back-from-gateiron, return-to#where-a-sign-in-returns-to
---
# Links To and From GateIron

## Back from GateIron

A site's link to a GateIron.com page (Account, Display and Accessibility, its own Preferences section) opens in the
same tab and carries the way back. GateIron then shows Back to the site, by the name in its manifest, and the link
returns to the page the person left.

```html
<script src="/brand/wayBack.js" defer></script>
<a href="https://GateIron.com/prefs/ui?as=<sub>" data-gi-from="nue">Display and Accessibility</a>
```

- Load `wayBack.js` on every page with such a link. As a link marked `data-gi-from` (the site's ns) is used, it adds
  `?from=<ns>&back=<the page's address, its query and # included>`.
- `settingsHtml` and `prefsNavHtml` take `from: '<ns>'` and mark the GateIron links they draw.
- A page a script opens: `location.href = GateIronWayBack.withBack(href, '<ns>')`. On the server,
  `require('gateiron-shared/wayBack').withBack(href, ns, back)`, where `back` is the page's whole address.
- GateIron takes `back` only on the origin of one of the site's sign-in client's redirect URIs, up to 2000
  characters, and shows nothing for any other.

## Where a Sign-In Returns To

Every site that takes a `returnTo` (or any address to send the browser to after a sign-in) passes it through
`safeReturnTo`, on the server and in a page. A site does not write its own check. It gives back a path on the site, or
`'/'` (or the second argument) for anything that could reach another host.

```js
const { safeReturnTo } = require('gateiron-shared/returnTo');   // or: import { safeReturnTo } from 'gateiron-shared/returnTo'
res.redirect(safeReturnTo(req.query.returnTo));
```

In a page, serve `assets/returnTo.js` and call `GateIronReturnTo.safeReturnTo(value)`.
